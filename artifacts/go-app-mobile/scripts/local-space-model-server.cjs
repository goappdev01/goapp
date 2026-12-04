/* Development adapter only. Private models never enter Git or the public Metro asset bundle.
 * Every catalogue/access request is authorised by GO's existing API and space ownership. */
const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const { join } = require('node:path');
const { homedir } = require('node:os');
const { createHash, randomBytes } = require('node:crypto');
const { privateSpacesUrl } = require('./local-space-api.cjs');
const PREFIX = '/_go-spaces-local/';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const defaultRoot = () => join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'GO Espacios', 'models');
function createLocalSpaceModelMiddleware(options = {}) {
  const recovery = require('./local-space-recovery-server.cjs').createLocalSpaceRecoveryMiddleware(options.recovery || {});
  const root = options.root || defaultRoot(), fetcher = options.fetch || fetch, now = options.now || Date.now;
  const tickets = new Map();
  const json = (res, status, value) => { res.writeHead(status, { 'Content-Type': 'application/json',
    'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(value)); };
  async function catalogue() {
    let entries; try { entries = await fs.readdir(root, { withFileTypes: true }); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    const models = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !uuid.test(entry.name)) continue;
      const directory = join(root, entry.name);
      const model = JSON.parse(await fs.readFile(join(directory, 'manifest.json'), 'utf8'));
      if (model.id !== entry.name || !uuid.test(model.spaceId) || !uuid.test(model.versionId)
        || !((model.provider === 'colmap-openmvs' && /^colmap-[a-f0-9]{16,64}$/.test(model.modelVersion))
          || (model.provider === 'go-hybrid' && /^hybrid-[a-f0-9]{16,64}$/.test(model.modelVersion)
            && model.provenance?.simulated === true)) || model.calibratedMeters !== false
        || !/^[a-f0-9]{64}$/.test(model.sha256) || !Number.isSafeInteger(model.bytes)
        || model.bytes < 20 || model.bytes > 40_000_000) throw Error('Invalid local model manifest');
      if (model.reviewDisposition !== undefined && (!uuid.test(model.reviewDisposition.decisionId)
        || typeof model.reviewDisposition.hidden !== 'boolean')) throw Error('Invalid model presentation review');
      const file = join(directory, 'model.glb'), bytes = await fs.readFile(file);
      if (bytes.length !== model.bytes || bytes.subarray(0, 4).toString('ascii') !== 'glTF'
        || createHash('sha256').update(bytes).digest('hex') !== model.sha256) throw Error('Invalid private model file');
      models.push({ file, descriptor: { id: model.id, spaceId: model.spaceId, versionId: model.versionId,
        modelVersion: model.modelVersion, name: String(model.name).slice(0, 120), bytes: model.bytes,
        provider: model.provider, calibratedMeters: false, partial: model.partial === true, sha256: model.sha256,
        initialCamera: model.initialCamera, ...(model.reviewDisposition ? { reviewDisposition: {
          decisionId: model.reviewDisposition.decisionId, hidden: model.reviewDisposition.hidden } } : {}) } });
    }
    return models;
  }
  return async function localModels(req, res, next) {
    if (req.url?.startsWith('/_go-spaces-local/recover/')) return recovery(req, res, next);
    if (!req.url?.startsWith(PREFIX)) return next();
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization,Content-Type', 'Access-Control-Allow-Methods': 'POST,GET,OPTIONS' }); res.end(); return; }
    const path = req.url.split('?')[0];
    if (req.method === 'GET' && path.startsWith(PREFIX + 'file/')) {
      const key = path.slice((PREFIX + 'file/').length), ticket = tickets.get(key);
      if (!ticket || ticket.expires <= now()) { tickets.delete(key); json(res, 403, { error: 'Acceso caducado.' }); return; }
      res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Content-Length': ticket.bytes,
        'Cache-Control': 'private,no-store', 'Access-Control-Allow-Origin': '*' });
      const stream = createReadStream(ticket.file); stream.on('error', () => res.destroy()); stream.pipe(res); return;
    }
    if (req.method !== 'POST' || ![PREFIX + 'catalog', PREFIX + 'access'].includes(path)) {
      json(res, 404, { error: 'Acción no disponible.' }); return;
    }
    const auth = req.headers.authorization;
    if (typeof auth !== 'string' || !/^Bearer [A-Za-z0-9._~-]+$/.test(auth)) {
      json(res, 401, { error: 'Vuelve a iniciar sesión.' }); return;
    }
    try {
      let raw = ''; for await (const chunk of req) { raw += chunk.toString(); if (raw.length > 4096) throw Error('Body too large'); }
      const input = raw ? JSON.parse(raw) : {};
      const response = await fetcher(privateSpacesUrl(options.apiBase),
        { headers: { Authorization: auth }, signal: AbortSignal.timeout(15000) });
      if (!response.ok) { json(res, [401, 403].includes(response.status) ? response.status : 503,
        { error: 'No se pudo verificar el acceso al espacio.' }); return; }
      const payload = await response.json();
      if (!Array.isArray(payload.spaces)) throw Error('Invalid ownership response');
      const allowed = new Map(payload.spaces.map(space => [space.id, space]));
      const models = (await catalogue()).filter(model => allowed.has(model.descriptor.spaceId)).map(model => ({ ...model,
        descriptor: { ...model.descriptor, homeId: allowed.get(model.descriptor.spaceId).import_key } }));
      if (path === PREFIX + 'catalog') { json(res, 200, { version: 1, models: models.map(model => model.descriptor) }); return; }
      const model = models.find(model => model.descriptor.id === input.id);
      if (!model) { json(res, 404, { error: 'El modelo no está disponible para esta cuenta.' }); return; }
      for (const [key, ticket] of tickets) if (ticket.expires <= now()) tickets.delete(key);
      const ticket = randomBytes(32).toString('hex');
      tickets.set(ticket, { file: model.file, bytes: model.descriptor.bytes, expires: now() + 300000 });
      json(res, 200, { version: 1, model: model.descriptor, path: PREFIX + 'file/' + ticket, expiresIn: 300 });
    } catch { json(res, 503, { error: 'No se pudo abrir la reconstrucción local. Los archivos se conservan.' }); }
  };
}
module.exports = { createLocalSpaceModelMiddleware, defaultRoot };

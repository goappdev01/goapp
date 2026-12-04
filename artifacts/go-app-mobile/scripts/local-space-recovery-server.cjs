/* PC1 only: recover the explicitly authorised room's ORIGINAL device files.
 * No provider requests, database changes, public downloads, or queue mutations. */
const fs = require('node:fs/promises');
const { createWriteStream } = require('node:fs');
const { join } = require('node:path');
const { homedir } = require('node:os');
const { createHash, randomBytes } = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { privateSpacesUrl } = require('./local-space-api.cjs');
const PREFIX = '/_go-spaces-local/recover/';
const SPACE = '5111d445-783c-44e4-be07-0360014ae4af';
function createLocalSpaceRecoveryMiddleware(options = {}) {
  const root = options.root || join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'GO Espacios', 'recovered');
  const fetcher = options.fetch || fetch, inflight = new Set();
  const json = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
  return async (req, res, next) => {
    if (!req.url?.startsWith(PREFIX)) return next();
    const match = /^\/_go-spaces-local\/recover\/([a-f0-9-]{36})\/([a-z0-9][a-z0-9-]{0,119})$/.exec(req.url);
    if (req.method !== 'POST' || !match || match[1] !== SPACE) return json(res, 404, { error: 'Recuperación no disponible.' });
    const auth = req.headers.authorization;
    if (typeof auth !== 'string' || !/^Bearer [A-Za-z0-9._~-]+$/.test(auth)) return json(res, 401, { error: 'Vuelve a iniciar sesión.' });
    let staging, lock;
    try {
      const verified = await fetcher(privateSpacesUrl(options.apiBase),
        { headers: { Authorization: auth }, signal: AbortSignal.timeout(15000) });
      if (!verified.ok) return json(res, [401, 403].includes(verified.status) ? verified.status : 503, { error: 'No se pudo comprobar el acceso privado.' });
      const payload = await verified.json();
      if (!Array.isArray(payload.spaces) || !payload.spaces.some(row => row.id === SPACE))
        return json(res, 403, { error: 'Este espacio no corresponde a tu cuenta.' });
      if (match[2] === 'report' && req.headers['content-type'] === 'application/json') {
        let body = '';
        for await (const chunk of req) { body += chunk.toString(); if (body.length > 32768) throw Error('report_size'); }
        const report = JSON.parse(body);
        if (report.version !== 1 || report.spaceId !== SPACE || !Array.isArray(report.items) || report.items.length > 24
          || report.items.some(item => !/^[a-z0-9][a-z0-9-]{0,119}$/.test(item.id)
            || typeof item.available !== 'boolean' || !Number.isSafeInteger(item.declaredBytes) || item.declaredBytes < 1
            || item.actualBytes !== null && (!Number.isSafeInteger(item.actualBytes) || item.actualBytes < 1)))
          return json(res, 400, { error: 'No se pudo verificar el inventario.' });
        const directory = join(root, SPACE); await fs.mkdir(directory, { recursive: true });
        // Only whitelisted file metadata, never tokens or device filesystem paths.
        const safe = { version: 1, spaceId: SPACE, receivedAt: new Date().toISOString(), items: report.items.map(item => ({
          id: item.id, name: String(item.name || item.id).slice(0, 120), available: item.available,
          declaredBytes: item.declaredBytes, actualBytes: item.actualBytes,
          outcome: ['saved', 'missing', 'failed', 'pending'].includes(item.outcome) ? item.outcome : 'pending',
          sha256: /^[a-f0-9]{64}$/.test(item.sha256 || '') ? item.sha256 : null,
        })) };
        await fs.writeFile(join(directory, `device-inventory-${Date.now()}-${randomBytes(4).toString('hex')}.json`), JSON.stringify(safe, null, 2), { flag: 'wx' });
        return json(res, 200, { version: 1, spaceId: SPACE, items: safe.items.length });
      }
      const id = match[2], expected = Number(req.headers['x-go-file-bytes']), mimeType = req.headers['content-type'];
      if (!Number.isSafeInteger(expected) || expected < 1 || expected > 1000000000
        || !['video/mp4', 'video/quicktime'].includes(mimeType)) return json(res, 413, { error: 'Archivo fuera de los límites de recuperación.' });
      const key = `${SPACE}/${id}`;
      if (inflight.has(key)) return json(res, 409, { error: 'Este vídeo ya se está conservando.' });
      lock = key;
      inflight.add(lock);
      const directory = join(root, SPACE); await fs.mkdir(directory, { recursive: true });
      staging = join(directory, `${id}-${randomBytes(8).toString('hex')}.partial`);
      let bytes = 0; const digest = createHash('sha256');
      const measure = new Transform({ transform(chunk, _encoding, done) {
        bytes += chunk.length;
        if (bytes > expected) return done(Error('size'));
        digest.update(chunk); done(null, chunk);
      } });
      await pipeline(req, measure, createWriteStream(staging, { flags: 'wx' }));
      if (bytes !== expected) throw Error('size');
      const sha256 = digest.digest('hex'), ext = mimeType === 'video/quicktime' ? 'mov' : 'mp4';
      const filename = `${id}-${sha256}.${ext}`, destination = join(directory, filename);
      // Link exclusively: a retry cannot overwrite an existing original, even on Windows.
      try { await fs.link(staging, destination); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
      const confirmed = await fs.stat(destination);
      if (confirmed.size !== bytes) throw Error('receipt');
      let name = id; try { name = decodeURIComponent(String(req.headers['x-go-file-name'] || id)).slice(0, 120); } catch {}
      const receipt = { version: 1, spaceId: SPACE, id, name, mimeType, bytes, sha256, filename, recoveredAt: new Date().toISOString() };
      try { await fs.writeFile(join(directory, `${id}-${sha256}.json`), JSON.stringify(receipt, null, 2), { flag: 'wx' }); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
      await fs.unlink(staging); staging = null;
      json(res, 200, { version: 1, spaceId: SPACE, id, bytes, sha256 });
    } catch { if (!res.destroyed) json(res, 503, { error: 'La copia sigue pendiente. El vídeo del dispositivo se conserva.' }); }
    finally { if (lock) inflight.delete(lock); /* interrupted .partial files are retained for diagnosis */ }
  };
}
module.exports = { createLocalSpaceRecoveryMiddleware };

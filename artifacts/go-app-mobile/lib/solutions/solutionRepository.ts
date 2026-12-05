import { newSolutionFile, validateSolutionFile, safeCommercialUrl, type SolutionFile, type SolutionScope, type UsualProvider } from './solutionContract';
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<unknown> };
const component = (s: string) => encodeURIComponent(s);
const key = (s: SolutionScope) => `go_solutions_v1:${[s.userId, s.organizationId ?? 'private', s.spaceId, s.incidentId, s.versionId].map(component).join(':')}`;
const providersKey = (userId: string, org: string | null) => `go_usual_providers_v1:${component(userId)}:${component(org ?? 'private')}`;
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const providerRows = (raw: string | null): UsualProvider[] => {
  const rows = JSON.parse(raw ?? '[]');
  if (!Array.isArray(rows) || rows.some(p => !p.id || typeof p.name !== 'string' || !p.name.trim()
    || typeof p.preferences !== 'string' || p.website !== undefined && typeof p.website !== 'string')
    || new Set(rows.map(p => p.id)).size !== rows.length)
    throw Error('No se pudo leer la lista de proveedores. Los datos se conservan.');
  for (const p of rows) if (p.website) safeCommercialUrl(p.website);
  return rows;
};
/** Companion to the existing incident engine. Local persistence only; no claimed remote sync. */
export function createSolutionRepository(storage: Storage) {
  const writes = new Map<string, Promise<unknown>>();
  const serial = <T,>(id: string, run: () => Promise<T>) => {
    const next = (writes.get(id) ?? Promise.resolve()).catch(() => {}).then(run);
    writes.set(id, next); return next;
  };
  async function read(scope: SolutionScope) {
    if (!scope.userId || !scope.spaceId || !scope.incidentId || !scope.versionId) throw Error('No se pudo verificar la ubicación.');
    const raw = await storage.getItem(key(scope));
    const file = raw ? JSON.parse(raw) as SolutionFile : newSolutionFile(scope);
    validateSolutionFile(file, scope); return copy(file);
  }
  return {
    async load(scope: SolutionScope) { await writes.get(key(scope))?.catch(() => {}); return read(scope); },
    save(file: SolutionFile, expectedRevision: number, authorized: () => Promise<boolean>) {
      const intended = copy(file);
      return serial(key(intended.scope), async () => {
        if (!await authorized()) throw Error('La sesión ha cambiado. El borrador se conserva.');
        const current = await read(intended.scope);
        if (current.revision !== expectedRevision) throw Error('Hay otro cambio guardado. Cierra y vuelve a abrir para revisarlo; el borrador se conserva.');
        const next = { ...intended, revision: expectedRevision + 1 };
        validateSolutionFile(next, intended.scope);
        if (!await authorized()) throw Error('La sesión ha cambiado.');
        await storage.setItem(key(intended.scope), JSON.stringify(next)); return copy(next);
      });
    },
    async providers(userId: string, org: string | null): Promise<UsualProvider[]> {
      await writes.get(providersKey(userId, org))?.catch(() => {});
      return providerRows(await storage.getItem(providersKey(userId, org)));
    },
    saveProvider(userId: string, org: string | null, provider: UsualProvider, authorized: () => Promise<boolean>) {
      return serial(providersKey(userId, org), async () => {
        if (!await authorized() || !provider.name.trim()) throw Error('Revisa la sesión y el nombre del proveedor.');
        if (provider.website) safeCommercialUrl(provider.website);
        const rows = providerRows(await storage.getItem(providersKey(userId, org)));
        const next = [...rows.filter(p => p.id !== provider.id), copy(provider)];
        providerRows(JSON.stringify(next));
        if (!await authorized()) throw Error('La sesión ha cambiado.');
        await storage.setItem(providersKey(userId, org), JSON.stringify(next)); return next;
      });
    },
  };
}

import type { SpaceTrashItem } from './spaceRemoval';

export type WorkspacePage = 'workspace' | 'home' | 'spaces' | 'create' | 'videos' | 'player' | 'file'
  | 'visit' | 'viewer' | 'incident' | 'incidents' | 'plans' | 'photos' | 'documents' | 'calendar' | 'management';
export type WorkspacePreferences = { activeSpaceId: string | null; models: Record<string, string>; trash?: SpaceTrashItem[] };
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function validSpaceTrashItem(item: SpaceTrashItem): boolean {
  return !!item && ['space','video'].includes(item.kind) && uuid.test(item.spaceId)
    && typeof item.id === 'string' && /^[a-z0-9][a-z0-9-]{0,119}$/i.test(item.id)
    && (item.kind !== 'space' || item.id === item.spaceId) && typeof item.name === 'string'
    && item.name.length > 0 && item.name.length <= 200 && typeof item.at === 'string' && Number.isFinite(Date.parse(item.at));
}
const empty = (): WorkspacePreferences => ({ activeSpaceId: null, models: {} });
const key = (userId: string) => `go_spaces_workspace_v1:${encodeURIComponent(userId)}`;

/** IDs are preferences, never grants. Revalidate against the authenticated catalogue on every entry. */
export function createSpaceWorkspaceStore(storage: Storage) {
  const writes = new Map<string, Promise<void>>();
  return {
    async load(userId: string): Promise<WorkspacePreferences> {
      if (!userId) return empty();
      await writes.get(userId)?.catch(() => {});
      const raw = await storage.getItem(key(userId));
      if (!raw) return empty();
      let row;
      try { row = JSON.parse(raw); } catch { throw Error('No se pudo leer la selección y la papelera. Los datos se conservan.'); }
      {
        if (row?.trash !== undefined && (!Array.isArray(row.trash) || row.trash.some((item: SpaceTrashItem) => !validSpaceTrashItem(item))))
          throw Error('No se pudo leer la papelera. Los datos se conservan.');
        return { activeSpaceId: uuid.test(row?.activeSpaceId) ? row.activeSpaceId : null,
          ...(row?.trash !== undefined ? { trash: row.trash } : {}),
          models: Object.fromEntries(Object.entries(row?.models ?? {}).filter(([space, version]) =>
            uuid.test(space) && typeof version === 'string' && uuid.test(version))) as Record<string, string> };
      }
    },
    async save(userId: string, value: WorkspacePreferences) {
      if (!userId || value.activeSpaceId !== null && !uuid.test(value.activeSpaceId)
        || Object.entries(value.models).some(([space, version]) => !uuid.test(space) || !uuid.test(version))
        || value.trash !== undefined && (!Array.isArray(value.trash) || value.trash.some(item => !validSpaceTrashItem(item))))
        throw Error('No se pudo conservar la selección de espacio.');
      const next = (writes.get(userId) ?? Promise.resolve()).catch(() => {}).then(() =>
        storage.setItem(key(userId), JSON.stringify(value)));
      writes.set(userId, next);
      try { await next; } finally { if (writes.get(userId) === next) writes.delete(userId); }
    },
  };
}

export function accessibleActiveSpace<T extends { id: string }>(spaces: T[], id: string | null): T | null {
  return spaces.find(space => space.id === id) ?? null;
}
export function pushWorkspacePage(stack: WorkspacePage[], page: WorkspacePage): WorkspacePage[] {
  return stack.at(-1) === page ? stack : [...stack, page];
}
export function backWorkspacePage(stack: WorkspacePage[]): WorkspacePage[] {
  return stack.length > 1 ? stack.slice(0, -1) : stack;
}
/** Never replace a chosen version with a new experimental candidate. */
export function preferredSpaceModel<T extends { versionId: string }>(models: T[], preferred?: string): T | null {
  return preferred ? models.find(model => model.versionId === preferred) ?? null : models.length === 1 ? models[0] : null;
}

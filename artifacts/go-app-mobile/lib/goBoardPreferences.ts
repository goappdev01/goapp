export type BoardPreferences = { grid: boolean; archive: string };
type Record = { preferences: BoardPreferences; revision: number; pending: boolean; conflict?: boolean };
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
type Request = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
const valid = (p: BoardPreferences) => p && typeof p.grid === "boolean" && ["false", "true", "all"].includes(p.archive);
/** Account scoped durable preference queue; only voluntary changes are written. A remote conflict preserves the local choice for explicit review. */
export function createBoardPreferences(owner: string, storage: Storage, request: Request, active: () => boolean) {
  const key = `go_boards_preferences_v2:ADMIN:${owner}`;
  let record: Record = { preferences: { grid: false, archive: "false" }, revision: 0, pending: false };
  let queue = Promise.resolve();
  const check = () => { if (!active()) throw new Error("La cuenta ha cambiado."); };
  const persist = async (next: Record) => { check(); await storage.setItem(key, JSON.stringify(next)); check(); record = next; };
  const run = <T>(fn: () => Promise<T>): Promise<T> => { const result = queue.then(fn); queue = result.then(() => {}, () => {}); return result; };
  return {
    snapshot: () => record.preferences,
    load: () => run(async () => {
      check(); const raw = await storage.getItem(key); check();
      if (raw) { const saved = JSON.parse(raw) as Record; if (!valid(saved.preferences) || !Number.isInteger(saved.revision) || saved.revision < 0) throw new Error("Preferencias locales conservadas para revisión."); record = saved; }
      else { const legacy = await storage.getItem(`go_boards_list_preferences:ADMIN:${owner}`); check(); if (legacy) { const p = JSON.parse(legacy); if (valid(p)) await persist({ preferences: p, revision: 0, pending: true }); } }
      return record.preferences;
    }),
    choose: (preferences: BoardPreferences) => run(async () => { if (!valid(preferences)) throw new Error("Preferencias inválidas."); await persist({ ...record, preferences, pending: true, conflict: false }); return record.preferences; }),
    sync: () => run(async () => {
      check(); const rows = await request<Array<{ revision: number; preferences: BoardPreferences }>>("/preferences"); check(); const remote = rows[0];
      if (remote && !valid(remote.preferences)) throw new Error("Preferencias remotas inválidas.");
      if (record.conflict || (record.pending && remote && remote.revision !== record.revision && (remote.preferences.grid!==record.preferences.grid||remote.preferences.archive!==record.preferences.archive))) {
        await persist({ ...record, revision: remote?.revision || record.revision, conflict: true });
        throw new Error("Las preferencias cambiaron en otro dispositivo. Tu elección local se conserva; vuelve a elegir la presentación para confirmarla.");
      }
      if (record.pending) {
        const saved = await request<{ revision: number; preferences: BoardPreferences }>("/preferences", "PUT", { revision: remote?.revision ?? record.revision, preferences: record.preferences }); check();
        await persist({ preferences: saved.preferences, revision: saved.revision, pending: false });
      } else if (remote) await persist({ preferences: remote.preferences, revision: remote.revision, pending: false });
      return record.preferences;
    }),
  };
}

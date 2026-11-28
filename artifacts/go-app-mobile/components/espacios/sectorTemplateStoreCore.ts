import { emptyTemplateState, validateTemplate, validateTemplateTransition,
  type SectorTemplateState } from "./sectorTemplates";

export type TemplateStoragePort = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};
const key = (userId: string) => `go_espacios_sector_demo_v1:${userId}`;

export function createSectorTemplateStore(storage: TemplateStoragePort) {
  const updates = new Map<string, Promise<SectorTemplateState>>();
  const load = async (userId: string): Promise<SectorTemplateState> => {
    if (!userId) return emptyTemplateState();
    const raw = await storage.getItem(key(userId));
    if (!raw) return emptyTemplateState();
    try {
      const value = JSON.parse(raw) as SectorTemplateState;
      if (!value || !Array.isArray(value.templates) || !Array.isArray(value.assignments)
        || value.templates.some(item => !!validateTemplate(item, value.templates))) return emptyTemplateState();
      return { ...emptyTemplateState(), ...value };
    } catch { return emptyTemplateState(); }
  };
  const update = async (userId: string,
    change: (state: SectorTemplateState) => SectorTemplateState): Promise<SectorTemplateState> => {
    if (!userId) throw new Error("Falta una identidad ADMIN autorizada.");
    const previous = updates.get(userId) ?? Promise.resolve(emptyTemplateState());
    const next = previous.catch(() => emptyTemplateState()).then(async () => {
      const state = await load(userId);
      const updated = change(state);
      if (updated.templates.some(item => !!validateTemplate(item, updated.templates)))
        throw new Error("La plantilla contiene una configuración inválida.");
      const transitionError = validateTemplateTransition(state, updated);
      if (transitionError) throw new Error(transitionError);
      await storage.setItem(key(userId), JSON.stringify(updated));
      return updated;
    });
    updates.set(userId, next);
    try { return await next; } finally { if (updates.get(userId) === next) updates.delete(userId); }
  };
  return { load, update };
}

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createSectorTemplateStore } from "./sectorTemplateStoreCore";
import { emptyTemplateState, validateTemplate, validateTemplateTransition, type SectorTemplateState } from "./sectorTemplates";
import { hasHostedSpaceConfig, loadHostedConfig, putHostedConfig } from "./goSpaceGateway";

const local = createSectorTemplateStore(AsyncStorage);
const cacheKey = (userId: string) => `go_espacios_sector_demo_v1:${userId}`;
const backupKey = (userId: string) => `go_espacios_sector_prehost_v1:${userId}`;
const pending = new Map<string, Promise<SectorTemplateState>>();
const requestId = () => globalThis.crypto?.randomUUID?.() ??
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const n = Math.random() * 16 | 0; return (c === "x" ? n : (n & 3) | 8).toString(16);
  });

async function cache(userId: string, value: SectorTemplateState) {
  const old = await AsyncStorage.getItem(cacheKey(userId));
  if (old && old !== JSON.stringify(value) && !await AsyncStorage.getItem(backupKey(userId)))
    await AsyncStorage.setItem(backupKey(userId), old);
  await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(value));
}

export async function loadSectorTemplates(userId: string): Promise<SectorTemplateState> {
  if (!userId) return emptyTemplateState();
  if (!hasHostedSpaceConfig(userId)) return local.load(userId);
  const hosted = await loadHostedConfig<SectorTemplateState>(userId, "templates");
  if (hosted) {
    if (!Array.isArray(hosted.value.templates) || !Array.isArray(hosted.value.assignments)
      || hosted.value.templates.some(item => !!validateTemplate(item, hosted.value.templates)))
      throw Error("La configuración alojada de plantillas es inválida.");
    await cache(userId, hosted.value).catch(() => {});
    return hosted.value;
  }
  const previous = await local.load(userId);
  const saved = await putHostedConfig(userId, "templates", previous, -1, requestId());
  await cache(userId, saved.value).catch(() => {});
  return saved.value;
}

export async function updateSectorTemplates(userId: string,
  change: (state: SectorTemplateState) => SectorTemplateState): Promise<SectorTemplateState> {
  if (!userId) throw Error("Falta una identidad ADMIN autorizada.");
  if (!hasHostedSpaceConfig(userId)) return local.update(userId, change);
  const previous = pending.get(userId) ?? Promise.resolve(emptyTemplateState());
  const next = previous.catch(() => emptyTemplateState()).then(async () => {
    const hosted = await loadHostedConfig<SectorTemplateState>(userId, "templates");
    const current = hosted?.value ?? await local.load(userId);
    const changed = change(current);
    if (changed.templates.some(item => !!validateTemplate(item, changed.templates)))
      throw Error("La plantilla contiene una configuración inválida.");
    const invalid = validateTemplateTransition(current, changed);
    if (invalid) throw Error(invalid);
    const saved = await putHostedConfig(userId, "templates", changed, hosted?.revision ?? -1, requestId());
    await cache(userId, saved.value).catch(() => {});
    return saved.value;
  });
  pending.set(userId, next);
  try { return await next; } finally { if (pending.get(userId) === next) pending.delete(userId); }
}

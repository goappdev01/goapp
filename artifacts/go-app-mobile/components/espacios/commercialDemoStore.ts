import AsyncStorage from "@react-native-async-storage/async-storage";
import { emptyCommercialDemo, validatePlan, type CommercialDemoState } from "./commercialDemo";
import { hasHostedSpaceConfig, loadHostedConfig, putHostedConfig } from "./goSpaceGateway";

const key = (userId: string) => `go_espacios_commercial_demo_v2:${userId}`;
const updates = new Map<string, Promise<CommercialDemoState>>();
const backupKey = (userId: string) => `go_espacios_commercial_prehost_v2:${userId}`;
const requestId = () => globalThis.crypto?.randomUUID?.() ??
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const n = Math.random() * 16 | 0; return (c === "x" ? n : (n & 3) | 8).toString(16);
  });

async function cache(userId: string, value: CommercialDemoState) {
  const old = await AsyncStorage.getItem(key(userId));
  if (old && old !== JSON.stringify(value) && !await AsyncStorage.getItem(backupKey(userId)))
    await AsyncStorage.setItem(backupKey(userId), old);
  // Legacy hosted space configuration must not erase the local common tariff extension.
  const retained=old?JSON.parse(old).moduleEconomics:undefined;
  await AsyncStorage.setItem(key(userId), JSON.stringify(retained?{...value,moduleEconomics:retained}:value));
}

async function loadLocal(userId: string, strict = false): Promise<CommercialDemoState> {
  const raw = await AsyncStorage.getItem(key(userId));
  if (!raw) return emptyCommercialDemo();
  try {
    const parsed = JSON.parse(raw) as Partial<CommercialDemoState>;
    if (parsed.version !== 2 || !Array.isArray(parsed.plans) || !Array.isArray(parsed.contracts)) throw Error("Configuración económica no válida.");
    return { ...emptyCommercialDemo(), ...parsed };
  } catch { if(strict) throw Error("No se pudo leer la configuración económica. El original se conserva."); return emptyCommercialDemo(); }
}

export type CommercialStoreAccess = { canUse?: () => boolean; localOnly?: boolean };
const check = (access: CommercialStoreAccess) => { if(access.canUse && !access.canUse()) throw Error("El acceso económico ha cambiado. Vuelve a abrir la pantalla."); };
export async function loadCommercialDemo(userId: string, access: CommercialStoreAccess = {}): Promise<CommercialDemoState> {
  check(access);
  if(access.localOnly) { const result = await loadLocal(userId, true); check(access); return result; }
  if (!userId) return emptyCommercialDemo();
  if (!hasHostedSpaceConfig(userId)) return loadLocal(userId);
  const hosted = await loadHostedConfig<CommercialDemoState>(userId, "commercial");
  if (hosted) {
    if (hosted.value.version !== 2 || !Array.isArray(hosted.value.plans)
      || !Array.isArray(hosted.value.contracts)
      || hosted.value.plans.some(item => !!validatePlan(item, hosted.value.plans)))
      throw Error("La configuración comercial alojada es inválida.");
    await cache(userId, hosted.value).catch(() => {});
    return hosted.value;
  }
  const previous = await loadLocal(userId);
  const saved = await putHostedConfig(userId, "commercial", previous, -1, requestId());
  await cache(userId, saved.value).catch(() => {});
  return saved.value;
}
export async function updateCommercialDemo(userId: string, change: (state: CommercialDemoState) => CommercialDemoState, access: CommercialStoreAccess = {}): Promise<CommercialDemoState> {
  if (!userId) throw new Error("Falta una identidad ADMIN autorizada.");
  const previous = updates.get(userId) ?? Promise.resolve(emptyCommercialDemo());
  const next = previous.catch(() => emptyCommercialDemo()).then(async () => {
    check(access);
    const state = await loadCommercialDemo(userId, access); check(access);
    const updated = change(state);
    if (updated.plans.some(item => !!validatePlan(item, updated.plans)))
      throw Error("Las tarifas contienen una configuración inválida.");
    if (!access.localOnly && hasHostedSpaceConfig(userId)) {
      const hosted = await loadHostedConfig<CommercialDemoState>(userId, "commercial");
      if (!hosted) throw Error("No se pudo recuperar la revisión alojada.");
      const saved = await putHostedConfig(userId, "commercial", updated, hosted.revision, requestId());
      await cache(userId, saved.value).catch(() => {});
      return saved.value;
    }
    await AsyncStorage.setItem(key(userId), JSON.stringify(updated));
    return updated;
  });
  updates.set(userId, next);
  try { return await next; } finally { if (updates.get(userId) === next) updates.delete(userId); }
}

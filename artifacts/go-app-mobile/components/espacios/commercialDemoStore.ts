import AsyncStorage from "@react-native-async-storage/async-storage";
import { emptyCommercialDemo, type CommercialDemoState } from "./commercialDemo";

const key = (userId: string) => `go_espacios_commercial_demo_v2:${userId}`;
const updates = new Map<string, Promise<CommercialDemoState>>();

export async function loadCommercialDemo(userId: string): Promise<CommercialDemoState> {
  if (!userId) return emptyCommercialDemo();
  const raw = await AsyncStorage.getItem(key(userId));
  if (!raw) return emptyCommercialDemo();
  try {
    const parsed = JSON.parse(raw) as Partial<CommercialDemoState>;
    if (parsed.version !== 2 || !Array.isArray(parsed.plans) || !Array.isArray(parsed.contracts)) return emptyCommercialDemo();
    return { ...emptyCommercialDemo(), ...parsed };
  } catch { return emptyCommercialDemo(); }
}
export async function updateCommercialDemo(userId: string, change: (state: CommercialDemoState) => CommercialDemoState): Promise<CommercialDemoState> {
  if (!userId) throw new Error("Falta una identidad ADMIN autorizada.");
  const previous = updates.get(userId) ?? Promise.resolve(emptyCommercialDemo());
  const next = previous.catch(() => emptyCommercialDemo()).then(async () => {
    const state = await loadCommercialDemo(userId);
    const updated = change(state);
    await AsyncStorage.setItem(key(userId), JSON.stringify(updated));
    return updated;
  });
  updates.set(userId, next);
  try { return await next; } finally { if (updates.get(userId) === next) updates.delete(userId); }
}

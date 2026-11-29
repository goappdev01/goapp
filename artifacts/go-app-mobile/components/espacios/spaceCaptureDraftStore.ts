import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SpaceAttachment } from "./spatialTypes";
import { validCaptureItem } from "./spaceCaptureQueue";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const key = (userId: string, spaceId: string) => `go_espacios_capture_pending_v1:${userId}:${spaceId}`;

/** Account-scoped offline upload queue. The hosted media list is the source of truth. */
export const spaceCaptureDraftStore = {
  async load(userId: string, spaceId: string): Promise<SpaceAttachment[]> {
    if (!userId || !uuid.test(spaceId)) return [];
    const raw = await AsyncStorage.getItem(key(userId, spaceId));
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(item => validCaptureItem(userId, item)) : [];
    } catch { return []; }
  },
  async save(userId: string, spaceId: string, items: SpaceAttachment[]): Promise<void> {
    if (!userId || !uuid.test(spaceId) || items.some(item => !validCaptureItem(userId, item))
      || new Set(items.map(item => item.id)).size !== items.length)
      throw Error("La cola de capturas no corresponde a este espacio y cuenta.");
    await AsyncStorage.setItem(key(userId, spaceId), JSON.stringify(items));
  },
};

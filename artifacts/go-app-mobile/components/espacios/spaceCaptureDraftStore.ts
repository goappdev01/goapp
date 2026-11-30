import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SpaceAttachment } from "./spatialTypes";
import { captureQueueKey, validCaptureItem } from "./spaceCaptureQueue";


/** Account-scoped offline upload queue. The hosted media list is the source of truth. */
export const spaceCaptureDraftStore = {
  async load(userId: string, spaceId: string): Promise<SpaceAttachment[]> {
    const key = captureQueueKey(userId, spaceId);
    if (!key) return [];
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(item => validCaptureItem(userId, item)) : [];
    } catch { return []; }
  },
  async save(userId: string, spaceId: string, items: SpaceAttachment[]): Promise<void> {
    const key = captureQueueKey(userId, spaceId);
    if (!key || items.some(item => !validCaptureItem(userId, item))
      || new Set(items.map(item => item.id)).size !== items.length)
      throw Error("La cola de capturas no corresponde a este espacio y cuenta.");
    await AsyncStorage.setItem(key, JSON.stringify(items));
  },
};

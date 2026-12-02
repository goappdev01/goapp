import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import { ensureAuthSession } from '@/lib/authSession';
import { spaceMediaUri } from './localMediaStore';
import type { SpaceAttachment } from './spatialTypes';

const SALON = '5111d445-783c-44e4-be07-0360014ae4af';
export const canRecoverCapturesOnPc1 = (spaceId: string) => __DEV__ && spaceId === SALON
  && typeof Constants.expoConfig?.hostUri === 'string'
  && /^[a-zA-Z0-9.\[\]:-]+:8089$/.test(Constants.expoConfig.hostUri);

/** Preserve originals; never remove a queue entry or authorise reconstruction. */
export async function recoverCapturesOnPc1(userId: string, spaceId: string, items: SpaceAttachment[],
  onProgress: (done: number, total: number) => void) {
  if (!canRecoverCapturesOnPc1(spaceId)) throw Error('La recuperación solo está disponible en PC1 para este espacio.');
  const result = { saved: 0, missing: 0, failed: 0 };
  // Hosted metadata points at the prepared MP4. Its original MOV may still be in
  // the account directory after upload. Only IDs explicitly associated with this
  // room's queue/catalogue are considered; never scan another room/account.
  const originals = [...new Map(items.filter(item => item.kind === 'video' && item.phase === null
    && /^[a-z0-9][a-z0-9-]{0,119}$/.test(item.id)).map(item => [item.id, item])).values()];
  onProgress(0, originals.length);
  for (const [index, item] of originals.entries()) {
    let uri: string | null = null, info: FileSystem.FileInfo | null = null, sourceMime = item.mimeType;
    for (const [extension, mime] of [['mov', 'video/quicktime'], ['mp4', 'video/mp4']]) {
      const source = spaceMediaUri(userId, { ...item, fileKey: `go-espacios-demo/${encodeURIComponent(userId)}/${item.id}.${extension}` });
      const candidate = source ? await FileSystem.getInfoAsync(source) : null;
      if (source && candidate?.exists && 'size' in candidate && candidate.size > 0) {
        uri = source; info = candidate; sourceMime = mime; break;
      }
    }
    if (!uri || !info?.exists || !('size' in info) || info.size < 1) result.missing++;
    else {
      let session = await ensureAuthSession();
      if (session?.user.id !== userId) throw Error('La sesión ha cambiado. Los vídeos se conservan.');
      const send = () => FileSystem.uploadAsync(`http://${Constants.expoConfig!.hostUri}/_go-spaces-local/recover/${spaceId}/${item.id}`, uri, {
        httpMethod: 'POST', uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT, mimeType: sourceMime,
        headers: { Authorization: `Bearer ${session!.access_token}`, 'Content-Type': sourceMime,
          'x-go-file-bytes': String(info.size), 'x-go-file-name': encodeURIComponent(item.name) },
      });
      try {
        let response = await send();
        if (response.status === 401) {
          session = await ensureAuthSession({ force: true, rejectedAccessToken: session.access_token });
          if (session?.user.id !== userId) throw Error('La sesión ha cambiado.');
          response = await send();
        }
        const receipt = response.status === 200 ? JSON.parse(response.body) : null;
        if (receipt?.spaceId !== spaceId || receipt.id !== item.id || receipt.bytes !== info.size
          || !/^[a-f0-9]{64}$/.test(receipt.sha256)) throw Error('No se pudo confirmar la copia.');
        result.saved++;
      } catch { result.failed++; }
    }
    onProgress(index + 1, originals.length);
  }
  return result;
}

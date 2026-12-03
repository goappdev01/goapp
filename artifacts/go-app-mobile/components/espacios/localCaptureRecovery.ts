import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import { ensureAuthSession } from '@/lib/authSession';
import { spaceMediaUri } from './localMediaStore';
import type { SpaceAttachment } from './spatialTypes';

const SALON = '5111d445-783c-44e4-be07-0360014ae4af';
export const canRecoverCapturesOnPc1 = (spaceId: string) => __DEV__ && spaceId === SALON
  && Constants.expoConfig?.hostUri === '100.105.48.111:8089';

/** Preserve originals; never remove a queue entry or authorise reconstruction. */
export async function recoverCapturesOnPc1(userId: string, spaceId: string, items: SpaceAttachment[],
  onProgress: (done: number, total: number) => void) {
  if (!canRecoverCapturesOnPc1(spaceId)) throw Error('La recuperación solo está disponible en PC1 para este espacio.');
  const result = { saved: 0, missing: 0, failed: 0 };
  const inventory: { id: string; name: string; available: boolean; declaredBytes: number; actualBytes: number | null;
    outcome: 'saved' | 'missing' | 'failed'; sha256?: string }[] = [];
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
    const record = { id: item.id, name: item.name, declaredBytes: item.sourceBytes || item.bytes,
      available: !!uri && !!info?.exists, actualBytes: info?.exists && 'size' in info ? info.size : null,
      outcome: 'missing' as 'saved' | 'missing' | 'failed' };
    inventory.push(record);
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
        record.outcome = 'saved'; Object.assign(record, { sha256: receipt.sha256 });
      } catch { result.failed++; record.outcome = 'failed'; }
    }
    onProgress(index + 1, originals.length);
  }
  const session = await ensureAuthSession();
  if (session?.user.id !== userId) throw Error('La sesión ha cambiado. Los vídeos se conservan.');
  const report = await fetch(`http://${Constants.expoConfig!.hostUri}/_go-spaces-local/recover/${spaceId}/report`, {
    method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: 1, spaceId, items: inventory }),
  });
  if (!report.ok) throw Error('Las copias completadas se conservan, pero no se pudo confirmar su inventario. Puedes reintentar.');
  return result;
}

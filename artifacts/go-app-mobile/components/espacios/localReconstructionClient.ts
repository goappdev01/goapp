import Constants from 'expo-constants';
import { captureAuthIdentity, ensureAuthSession, isAuthIdentityCurrent } from '@/lib/authSession';
import type { CameraPose } from './spatialTypes';

export type LocalReconstruction = { id: string; spaceId: string; versionId: string; modelVersion: string; homeId: string;
  name: string; bytes: number; provider: 'colmap-openmvs' | 'go-hybrid'; calibratedMeters: false; partial: boolean; sha256: string;
  initialCamera: CameraPose; reviewDisposition?: { decisionId: string; hidden: boolean } };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const valid = (row: LocalReconstruction) => uuid.test(row.id) && uuid.test(row.spaceId) && uuid.test(row.versionId)
  && ((/^colmap-[a-f0-9]{16,64}$/.test(row.modelVersion) && row.provider === 'colmap-openmvs')
    || (/^hybrid-[a-f0-9]{16,64}$/.test(row.modelVersion) && row.provider === 'go-hybrid'))
  && /^go-capture-[a-f0-9-]{36}$/.test(row.homeId) && row.calibratedMeters === false && Number.isSafeInteger(row.bytes) && row.bytes > 20
  && /^[a-f0-9]{64}$/.test(row.sha256) && row.initialCamera?.position
  && (row.reviewDisposition === undefined || uuid.test(row.reviewDisposition.decisionId) && typeof row.reviewDisposition.hidden === 'boolean')
  && [row.initialCamera.position.x, row.initialCamera.position.y, row.initialCamera.position.z,
    row.initialCamera.yaw, row.initialCamera.pitch].every(Number.isFinite);
const base = () => {
  const host = Constants.expoConfig?.hostUri;
  return typeof host === 'string' && /^[a-zA-Z0-9.\[\]:-]+:8089$/.test(host) ? `http://${host}` : null;
};
async function localRequest<T>(userId: string, action: 'catalog' | 'access', input: object): Promise<T | null> {
  const server = base(); if (!server) return null;
  const identity = await captureAuthIdentity();
  let session = await ensureAuthSession();
  if (!identity || identity.userId !== userId || session?.user.id !== userId) throw Error('La sesión ha cambiado.');
  const send = () => fetch(`${server}/_go-spaces-local/${action}`, { method: 'POST',
    headers: { Authorization: `Bearer ${session!.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  let response = await send();
  if (response.status === 401) {
    session = await ensureAuthSession({ force: true, rejectedAccessToken: session.access_token });
    if (session?.user.id !== userId) throw Error('Vuelve a iniciar sesión.');
    response = await send();
  }
  if (!await isAuthIdentityCurrent(identity)) throw Error('La cuenta ha cambiado.');
  if (response.status === 404) return null; // Existing Metro without this opt-in adapter.
  if (action === 'catalog' && !response.headers.get('content-type')?.includes('application/json')) return null;
  if (!response.ok) throw Error('No se pudo abrir la reconstrucción local. Los archivos se conservan.');
  return response.json() as Promise<T>;
}
export async function loadLocalReconstructions(userId: string): Promise<LocalReconstruction[]> {
  const result = await localRequest<{ version: number; models: LocalReconstruction[] }>(userId, 'catalog', {});
  if (!result) return [];
  if (result.version !== 1 || !Array.isArray(result.models) || result.models.some(row => !valid(row)))
    throw Error('No se pudo verificar el catálogo local.');
  return result.models;
}
export async function openLocalReconstruction(userId: string, id: string) {
  const result = await localRequest<{ version: number; model: LocalReconstruction; path: string; expiresIn: number }>(userId, 'access', { id });
  if (!result || result.version !== 1 || !valid(result.model) || result.model.id !== id || result.expiresIn !== 300
    || !/^\/_go-spaces-local\/file\/[a-f0-9]{64}$/.test(result.path)) throw Error('No se pudo verificar el modelo privado.');
  return { ...result.model, modelUrl: base() + result.path };
}

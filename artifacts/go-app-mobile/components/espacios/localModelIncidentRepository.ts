import { legacyModelAnchorValid } from './incidentCompatibility';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { LocalStoragePort } from './incidentRepositoryCore';
import type { HostedModelIncident, ModelIncidentRecord } from './goSpaceGateway';
import { validSpatialAnchor } from './spaceAssetContract';
import { sameModelIncident } from './modelIncidentHelpers';
import { validDate } from './incidentWorkflow';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
type Receipt = { body: unknown; row: HostedModelIncident };
type Document = { version: 1; rows: HostedModelIncident[]; commands: Record<string, Receipt> };
const key = (userId: string, spaceId: string) => `go_spaces_private_models_v1:${userId}:${spaceId}`;
const indexKey = (userId: string) => `go_spaces_private_models_v1:${userId}:index`;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

/** Local storage adapter for the SAME incident contract. No separate incident engine or server identity. */
export function createLocalModelIncidentRepository(storage: LocalStoragePort) {
  const writes = new Map<string, Promise<unknown>>();
  function scope(userId: string, spaceId: string) {
    if (!uuid.test(userId) || !uuid.test(spaceId)) throw Error('La cuenta o el espacio no son válidos.');
  }
  async function document(userId: string, spaceId: string): Promise<Document> {
    scope(userId, spaceId);
    const raw = await storage.getItem(key(userId, spaceId));
    if (!raw) return { version: 1, rows: [], commands: {} };
    const value = JSON.parse(raw) as Document;
    if (value.version !== 1 || !Array.isArray(value.rows) || !value.commands
      || value.rows.some(row => row.space_id !== spaceId || (!validSpatialAnchor(row.record?.spatialAnchor) && !legacyModelAnchorValid(row.record?.anchor))))
      throw Error('No se pudo leer el registro local. Los datos se conservan para revisión.');
    return value;
  }
  return {
    async load(userId: string, spaceId: string) {
      await writes.get(userId)?.catch(() => {});
      return clone((await document(userId, spaceId)).rows);
    },
    async all(userId: string) {
      if (!uuid.test(userId)) throw Error('La cuenta no es válida.');
      await writes.get(userId)?.catch(() => {});
      const spaces = JSON.parse(await storage.getItem(indexKey(userId)) ?? '[]') as unknown;
      if (!Array.isArray(spaces) || spaces.some(id => typeof id !== 'string' || !uuid.test(id)))
        throw Error('No se pudo leer el índice local. Los datos se conservan.');
      return (await Promise.all(spaces.map(async id => (await document(userId, id)).rows))).flat();
    },
    async put(userId: string, spaceId: string, record: ModelIncidentRecord, expectedRevision: number, requestId: string) {
      scope(userId, spaceId);
      if (!uuid.test(requestId) || !Number.isSafeInteger(expectedRevision) || expectedRevision < -1
        || !validSpatialAnchor(record.spatialAnchor) || record.spatialAnchor.spaceId !== spaceId
        || record.spatialAnchor.location.mode !== 'mesh3d' || record.spatialAnchor.location.calibratedMeters
        || !/^(?:colmap|hybrid)-[a-f0-9]{16,64}$/.test(record.anchor.modelVersion) || !record.title.trim()
        || !Number.isSafeInteger(record.number) || record.number < 1
        || !['pendiente', 'asignada', 'en_proceso', 'resuelta', 'reabierta'].includes(record.status)
        || !['baja', 'media', 'alta'].includes(record.priority)
        || record.responsibleId != null && record.responsibleId !== userId
        || record.plannedFor && !validDate(record.plannedFor) || record.dueOn && !validDate(record.dueOn)
        || record.plannedFor && record.dueOn && record.dueOn < record.plannedFor
        || (record.attachments ?? []).some(file => !file.fileKey.startsWith(`go-espacios-demo/${encodeURIComponent(userId)}/`)))
        throw Error('Revisa los datos de la incidencia. El borrador se conserva.');
      const copy = clone(record), body = { record: copy, expectedRevision };
      const pending = (writes.get(userId) ?? Promise.resolve()).catch(() => {}).then(async () => {
        const doc = await document(userId, spaceId), previous = doc.commands[requestId];
        if (previous) {
          if (!sameModelIncident(previous.body, body)) throw Error('La solicitud anterior contiene otro cambio.');
          return clone(previous.row);
        }
        const current = doc.rows.find(row => row.id === copy.id);
        if ((current?.revision ?? -1) !== expectedRevision)
          throw Error('La incidencia ha cambiado. Ábrela de nuevo; el borrador se conserva.');
        if (current && (copy.createdAt !== current.record.createdAt || copy.detectedOn !== current.record.detectedOn
          || (current.record.spatialAnchor ? !sameModelIncident(copy.spatialAnchor, current.record.spatialAnchor) : (!sameModelIncident(copy.anchor,current.record.anchor) || copy.spatialAnchor.location.mode !== 'mesh3d' || !sameModelIncident(copy.spatialAnchor.location.point,current.record.anchor.point) || !sameModelIncident(copy.spatialAnchor.location.normal,current.record.anchor.normal) || !sameModelIncident(copy.spatialAnchor.location.camera,current.record.anchor.camera)))))
          throw Error('La fecha de detección y la ubicación original se conservan.');
        if (doc.rows.some(row => row.id !== copy.id && row.record.number === copy.number)) throw Error('El número de incidencia ya existe.');
        const row: HostedModelIncident = { id: copy.id, space_id: spaceId, record: copy,
          revision: expectedRevision + 1, updated_at: copy.updatedAt };
        doc.rows = [...doc.rows.filter(item => item.id !== copy.id), row];
        doc.commands[requestId] = { body, row };
        const index = JSON.parse(await storage.getItem(indexKey(userId)) ?? '[]') as string[];
        await storage.setItem(indexKey(userId), JSON.stringify([...new Set([...index, spaceId])]));
        await storage.setItem(key(userId, spaceId), JSON.stringify(doc));
        return clone(row);
      });
      writes.set(userId, pending);
      try { return await pending; } finally { if (writes.get(userId) === pending) writes.delete(userId); }
    },
  };
}
export const localModelIncidents = createLocalModelIncidentRepository(AsyncStorage);

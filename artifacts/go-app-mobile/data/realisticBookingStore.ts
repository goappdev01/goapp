import type { ModuleEconomicsController } from './moduleEconomics';
import { canPublishRealisticVersion, emptyRealisticBookingDocument, makeRealisticContract,
  validateRealisticBinding, validateRealisticDocument, validateRealisticModel, validateRealisticTariff,
  type RealisticBookingDocument, type RealisticBookingModel, type RealisticBookingScope,
  type RealisticBookingZone, type RealisticCadence, type RealisticResourceBinding, type RealisticTariff } from "./realisticBookingContract";

export type RealisticBookingStorage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
const queues = new Map<string, Promise<unknown>>();
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export const realisticBookingStorageKey = (scope: RealisticBookingScope): string =>
  `go_realistic_booking_dev_v1:${encodeURIComponent(scope.ownerUserId)}:${encodeURIComponent(scope.businessId)}`;

/** Isolated local DEV document. Permission is injected from live identity, never from persisted flags. */
export function createRealisticBookingStore(options: {
  scope: RealisticBookingScope; storage: RealisticBookingStorage; canUse: () => boolean;
  isAdmin: () => boolean; economics?: ModuleEconomicsController; now?: () => string; resourceIds?: () => readonly string[];
}) {
  const scope = { ...options.scope }, key = realisticBookingStorageKey(scope);
  let snapshot = emptyRealisticBookingDocument(scope);
  const listeners = new Set<() => void>();
  const assertAllowed = () => { if (!options.canUse()) throw new Error("La cuenta o empresa ha cambiado. Vuelve a abrir la configuración."); };
  const assertAdmin = () => { assertAllowed(); if (!options.isAdmin()) throw new Error("Solo ADMIN puede configurar las tarifas de prueba."); };
  const notify = (doc: RealisticBookingDocument) => { snapshot = copy(doc); for (const listener of listeners) listener(); return copy(doc); };
  const read = async (): Promise<RealisticBookingDocument> => {
    assertAllowed(); const raw = await options.storage.getItem(key); assertAllowed();
    if (!raw) return emptyRealisticBookingDocument(scope);
    let next: RealisticBookingDocument;
    try { next = JSON.parse(raw); validateRealisticDocument(next, scope); }
    catch { throw new Error("No se pudo leer la configuración de prueba. Se conserva el original y no se reemplazará."); }
    return next;
  };
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const task = (queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(() => { assertAllowed(); return operation(); });
    const settled = task.then(() => undefined, () => undefined); queues.set(key, settled);
    void settled.finally(() => { if (queues.get(key) === settled) queues.delete(key); });
    return task;
  };
  const change = (expectedRevision: number, mutate: (next: RealisticBookingDocument) => void, admin = false) => enqueue(async () => {
    if (admin) assertAdmin();
    const next = await read(); assertAllowed(); if (admin) assertAdmin();
    if (!Number.isSafeInteger(expectedRevision) || next.revision !== expectedRevision)
      throw new Error("La configuración cambió en otra pantalla. Vuelve a cargarla antes de guardar.");
    mutate(next); next.revision++; validateRealisticDocument(next, scope);
    assertAllowed(); if (admin) assertAdmin();
    const raw = JSON.stringify(next); await options.storage.setItem(key, raw); assertAllowed(); if (admin) assertAdmin();
    const saved = await options.storage.getItem(key); assertAllowed(); if (admin) assertAdmin();
    if (saved !== raw) throw new Error("No se pudo verificar el guardado. Vuelve a cargar antes de reintentar.");
    return notify(next);
  });
  return {
    load: () => enqueue(async () => { const next = await read(); assertAllowed(); return notify(next); }),
    getSnapshot: () => { assertAllowed(); return copy(snapshot); },
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    savePlan: (plan: RealisticTariff, expectedRevision: number) => change(expectedRevision, next => {
      const error = validateRealisticTariff(plan, next.plans); if (error) throw new Error(error);
      next.plans = [...next.plans.filter(p => p.id !== plan.id), copy(plan)];
    }, true),
    confirmContract: (input: { planId: string; areaM2: number; cadence: RealisticCadence }, expectedRevision: number) => change(expectedRevision, next => {
      const plan = next.plans.find(p => p.id === input.planId); if (!plan) throw new Error("Selecciona una modalidad de prueba configurada por ADMIN.");
      next.contract = makeRealisticContract(plan, input, (options.now ?? (() => new Date().toISOString()))());
    }),
    confirmModuleContract: async (input:{offerId:string;quantity:number;catalogRevision:number},expectedRevision:number) => {
      assertAllowed();if(!options.economics)throw Error("La central de tarifas no está disponible.");
      const agreement=await options.economics.agreement("espacios",input.offerId,input.quantity,input.catalogRevision);assertAllowed();
      return change(expectedRevision,next=>{next.moduleAgreement=agreement;});
    },
    confirmAdvancedContract: async(input:{planId:string;areaM2:number;cadence:RealisticCadence;catalogRevision:number},expectedRevision:number)=>{
      assertAllowed();if(!options.economics)throw Error("La central de tarifas no está disponible.");const d=await options.economics.load();assertAllowed();if(d.revision!==input.catalogRevision)throw Error("Las condiciones han cambiado. Revisa antes de confirmar.");
      const plan=d.advancedPlans.find(p=>p.id===input.planId);if(!plan)throw Error("La modalidad no está disponible.");
      const contract=makeRealisticContract(plan,input,(options.now??(()=>new Date().toISOString()))());
      return change(expectedRevision,next=>{next.contract=contract;});
    },
    saveVersion: (model: RealisticBookingModel, expectedRevision: number) => change(expectedRevision, next => {
      const error = validateRealisticModel(model); if (error) throw new Error(error);
      if (next.versions.some(v => v.id === model.id || v.versionId === model.versionId)) throw new Error("Esta versión ya está conservada. Crea una referencia nueva sin sobrescribirla.");
      next.versions.push({ ...copy(model), state: "revision", authorized: false });
    }),
    saveBindings: (versionId: string, bindings: RealisticResourceBinding[], expectedRevision: number) => change(expectedRevision, next => {
      const model = next.versions.find(v => v.versionId === versionId);
      if (!model || model.state === "retirado") throw new Error("Selecciona una versión que pueda revisarse.");
      if (new Set(bindings.map(b => b.resourceId)).size !== bindings.length) throw new Error("Un recurso solo puede tener un punto por versión.");
      const resources = options.resourceIds?.();
      if (resources && bindings.some(b => !resources.includes(b.resourceId))) throw new Error("El recurso no pertenece al plano actual de esta empresa.");
      for (const binding of bindings) { const error = validateRealisticBinding(binding, model); if (error) throw new Error(error); }
      for (const binding of bindings) next.bindings = [...next.bindings.filter(b => b.modelVersionId !== versionId || b.resourceId !== binding.resourceId), copy(binding)];
      // An anchor edit revokes only this version's DEV publication, preserving older versions and anchors.
      model.state = "revision"; model.authorized = false;
      if (next.activeVersionId === versionId) next.activeVersionId = null;
    }),
    publishVersion: (versionId: string, input: { authorized: boolean; resourceIds: string[] }, expectedRevision: number) => change(expectedRevision, next => {
      const error = canPublishRealisticVersion(next, versionId, options.resourceIds?.() ?? input.resourceIds, input.authorized); if (error) throw new Error(error);
      const model = next.versions.find(v => v.versionId === versionId)!;
      model.authorized = true; model.state = "publicado_dev"; next.activeVersionId = versionId;
    }),
    updateZones: (zones: RealisticBookingZone[], expectedRevision: number) => change(expectedRevision, next => {
      if (new Set(zones.map(z => z.id)).size !== zones.length) throw new Error("La zona está repetida.");
      for (const zone of zones) next.zones = [...next.zones.filter(z => z.id !== zone.id), copy(zone)];
    }),
    retireVersion: (versionId: string, expectedRevision: number) => change(expectedRevision, next => {
      const model = next.versions.find(v => v.versionId === versionId); if (!model) throw new Error("No se encontró la versión.");
      model.state = "retirado"; model.authorized = false;
      if (next.activeVersionId === versionId) next.activeVersionId = null;
    }),
  };
}
export type RealisticBookingStore = ReturnType<typeof createRealisticBookingStore>;

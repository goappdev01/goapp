import { validateModuleAgreement, type ModuleAgreement } from './moduleEconomicContract';
import { contractable, snapshotTerms, validatePlan, type AgreedTerms, type AreaPlan } from "../components/espacios/commercialDemo";
import { validSpatialAnchor, type SpatialAnchorV2 } from "../components/espacios/spaceAssetContract";

/** DEV-only commercial rehearsal. None of these records grants a server entitlement or charges money. */
export type RealisticBookingScope = { ownerUserId: string; businessId: string };
export type RealisticCadence = "mensual" | "anual";
export type RealisticPriceComponents = {
  surfaceCentsPerM2: number | null;
  reconstructionCents: number | null;
  storageCents: number | null;
  maintenanceCents: number | null;
  updatesCents: number | null;
};
/** Components explain the agreed totals; they are not automatically added to them. */
export type RealisticTariff = AreaPlan & { components: RealisticPriceComponents };
export type RealisticSimulatedContract = {
  id: string; planId: string; areaM2: number; cadence: RealisticCadence;
  terms: AgreedTerms; components: RealisticPriceComponents;
  simulation: true; realEntitlement: false;
};
export type RealisticBookingModel = {
  id: string; spaceId: string; versionId: string; label: string; jobId?: string; zoneId?: string;
  /** Bundled synthetic test geometry only. Private models resolve a fresh URL at runtime. */
  assetRef?: "test-room-v1";
  state: "preparacion" | "revision" | "publicado_dev" | "retirado";
  authorized: boolean; createdAt: string;
};
export type RealisticResourceBinding = {
  resourceId: string; modelVersionId: string; anchor: SpatialAnchorV2; reviewed: boolean;
};
export type RealisticBookingZone = { id: string; floorName: string; roomName: string };
export type RealisticBookingDocument = {
  schemaVersion: 1; environment: "development"; scope: RealisticBookingScope; revision: number;
  plans: RealisticTariff[]; contract: RealisticSimulatedContract | null; moduleAgreement?: ModuleAgreement;
  versions: RealisticBookingModel[]; bindings: RealisticResourceBinding[];
  zones: RealisticBookingZone[]; activeVersionId: string | null;
};
export const emptyRealisticPriceComponents = (): RealisticPriceComponents => ({
  surfaceCentsPerM2: null, reconstructionCents: null, storageCents: null,
  maintenanceCents: null, updatesCents: null,
});
export function assertRealisticScope(scope: RealisticBookingScope): void {
  if (!scope || typeof scope.ownerUserId !== "string" || !scope.ownerUserId.trim()
    || typeof scope.businessId !== "string" || !scope.businessId.trim()) throw new Error("Selecciona una cuenta y una empresa autorizadas.");
}
export function emptyRealisticBookingDocument(scope: RealisticBookingScope): RealisticBookingDocument {
  assertRealisticScope(scope);
  return { schemaVersion: 1, environment: "development", scope: { ...scope }, revision: 0,
    plans: [], contract: null, versions: [], bindings: [], zones: [], activeVersionId: null };
}
export function validateRealisticTariff(plan: RealisticTariff, others: readonly RealisticTariff[]): string | null {
  if (!plan || typeof plan.id !== "string" || !plan.id.trim() || typeof plan.label !== "string"
    || typeof plan.conditions !== "string" || typeof plan.published !== "boolean") return "La modalidad de prueba no es válida.";
  const baseError = validatePlan(plan, others);
  if (baseError) return baseError;
  if (!plan.components || Object.keys(emptyRealisticPriceComponents()).some(key => {
    const value = plan.components[key as keyof RealisticPriceComponents];
    return value !== null && (!Number.isSafeInteger(value) || value < 0);
  })) return "El desglose debe contener importes no negativos o sin definir.";
  return null;
}
export function makeRealisticContract(plan: RealisticTariff, input: { areaM2: number; cadence: RealisticCadence }, at: string): RealisticSimulatedContract {
  if (!["mensual", "anual"].includes(input.cadence) || validateRealisticTariff(plan, [])
    || !contractable(plan, input.areaM2, input.cadence) || !Number.isFinite(Date.parse(at)))
    throw new Error("La superficie o modalidad de prueba no está disponible. No se ha realizado ningún cargo.");
  return { id: `simulated:${plan.id}:${at}`, planId: plan.id, areaM2: input.areaM2, cadence: input.cadence,
    terms: snapshotTerms(plan, input.cadence, at), components: { ...plan.components }, simulation: true, realEntitlement: false };
}
export function validateRealisticModel(model: RealisticBookingModel): string | null {
  if (!model || ![model.id, model.spaceId, model.versionId, model.label].every(v => typeof v === "string" && !!v.trim())
    || !["preparacion", "revision", "publicado_dev", "retirado"].includes(model.state)
    || typeof model.authorized !== "boolean" || !Number.isFinite(Date.parse(model.createdAt))
    || model.jobId !== undefined && (typeof model.jobId !== "string" || !model.jobId.trim())
    || model.zoneId !== undefined && (typeof model.zoneId !== "string" || !model.zoneId.trim())
    || model.assetRef !== undefined && model.assetRef !== "test-room-v1") return "La referencia privada del modelo no es válida.";
  // Signed URLs must never be serialized into this document.
  if (Object.keys(model).some(key => /url|token|key|password/i.test(key))) return "Las direcciones temporales se resuelven al abrir el visor, sin guardarlas.";
  return null;
}
export function validateRealisticBinding(binding: RealisticResourceBinding, model: RealisticBookingModel): string | null {
  if (!binding || typeof binding.resourceId !== "string" || !binding.resourceId.trim()
    || binding.modelVersionId !== model.versionId || binding.anchor?.spaceId !== model.spaceId
    || binding.anchor?.versionId !== model.versionId || typeof binding.reviewed !== "boolean"
    || binding.anchor?.location?.mode !== "mesh3d" || binding.anchor.location.frameId !== model.versionId) return "El punto no corresponde a esta versión y recurso.";
  try { if (!validSpatialAnchor(binding.anchor)) return "El punto de la superficie no es válido."; }
  catch { return "El punto de la superficie no es válido."; }
  return null;
}
export function canPublishRealisticVersion(doc: RealisticBookingDocument, versionId: string, resourceIds: readonly string[], authorized: boolean): string | null {
  const model = doc.versions.find(v => v.versionId === versionId);
  if (!model || model.state === "retirado") return "Selecciona una versión que pueda revisarse.";
  if (!authorized) return "Confirma expresamente la publicación de prueba de esta versión.";
  if ((!doc.contract || doc.contract.simulation !== true || doc.contract.realEntitlement !== false) && !doc.moduleAgreement)
    return "Confirma primero la contratación simulada. No se generará ningún cargo.";
  if (!resourceIds.length || resourceIds.some(id => typeof id !== "string" || !id.trim())
    || new Set(resourceIds).size !== resourceIds.length) return "Indica los recursos reservables originales del plano.";
  for (const id of resourceIds) {
    const binding = doc.bindings.find(item => item.modelVersionId === versionId && item.resourceId === id);
    if (!binding || !binding.reviewed || validateRealisticBinding(binding, model))
      return "Revisa la correspondencia de todos los recursos antes de publicar la versión de prueba.";
  }
  return null;
}
export function validateRealisticDocument(doc: RealisticBookingDocument, scope: RealisticBookingScope): void {
  const invalid = () => { throw new Error("La configuración de prueba no se pudo validar. Se conserva el original."); };
  if (!doc || doc.schemaVersion !== 1 || doc.environment !== "development" || !doc.scope
    || doc.scope.ownerUserId !== scope.ownerUserId || doc.scope.businessId !== scope.businessId
    || !Number.isSafeInteger(doc.revision) || doc.revision < 0
    || ![doc.plans, doc.versions, doc.bindings, doc.zones].every(Array.isArray)) return invalid();
  if (new Set(doc.plans.map(p => p.id)).size !== doc.plans.length
    || doc.plans.some(p => validateRealisticTariff(p, doc.plans))) return invalid();
  if (new Set(doc.versions.map(v => v.id)).size !== doc.versions.length
    || new Set(doc.versions.map(v => v.versionId)).size !== doc.versions.length
    || doc.versions.some(v => validateRealisticModel(v))) return invalid();
  if (new Set(doc.bindings.map(b => `${b.modelVersionId}:${b.resourceId}`)).size !== doc.bindings.length
    || doc.bindings.some(b => { const m = doc.versions.find(v => v.versionId === b.modelVersionId); return !m || validateRealisticBinding(b, m); })) return invalid();
  if (new Set(doc.zones.map(z => z.id)).size !== doc.zones.length || doc.zones.some(z => !z || ![z.id,z.floorName,z.roomName].every(v => typeof v === "string" && !!v.trim()))) return invalid();
  if (doc.versions.some(v => v.zoneId && !doc.zones.some(z => z.id === v.zoneId))) return invalid();
  if (doc.contract) {
    const c = doc.contract;
    if (c.simulation !== true || c.realEntitlement !== false || !["mensual","anual"].includes(c.cadence)
      || !Number.isFinite(c.areaM2) || c.areaM2 <= 0 || !c.terms
      || c.terms.cadence !== c.cadence || !Number.isFinite(Date.parse(c.terms.agreedAt))
      || ![c.terms.setupCents,c.terms.recurringCents].every(v => Number.isSafeInteger(v) && v >= 0)) return invalid();
  }
  if(doc.moduleAgreement){try{validateModuleAgreement(doc.moduleAgreement);if(doc.moduleAgreement.moduleKey!=="espacios")return invalid();}catch{return invalid();}}
  if (doc.activeVersionId !== null && !doc.versions.some(v => v.versionId === doc.activeVersionId && v.state === "publicado_dev" && v.authorized)) return invalid();
}

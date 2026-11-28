import type { IncidentStatus } from "./spatialTypes";

export type FieldKind = "texto" | "numero" | "fecha" | "si_no" | "opcion";
export type TemplateField = {
  id: string; label: string; kind: FieldKind; required: boolean; options: string[];
};
export type TemplateDefinition = {
  categories: string[];
  fields: TemplateField[];
  protocol: string[];
  checklist: string[];
  inspectionIntervalDays: number | null;
  allowedStatuses: IncidentStatus[];
  responsibleRoles: string[];
  resolutionDays: number | null;
  notifyOn: string[];
  escalationDays: number | null;
  requiredDocuments: string[];
  indicators: string[];
  reportSections: string[];
  addOns: { id: string; label: string; priceCents: number | null; published: boolean }[];
};
export type SectorTemplate = {
  id: string; familyId: string; version: number; name: string; sector: string;
  published: boolean; createdAt: string; definition: TemplateDefinition;
};
export type CompanyTemplateAssignment = {
  contractId: string; templateId: string; familyId: string; version: number;
  selectedCategories: string[]; enabledFields: string[]; selectedAddOns: string[];
  snapshot: TemplateDefinition; assignedAt: string;
};
export type SectorTemplateState = {
  templates: SectorTemplate[];
  assignments: CompanyTemplateAssignment[];
  activeTemplateId: string | null;
};

export const emptyTemplateState = (): SectorTemplateState =>
  ({ templates: [], assignments: [], activeTemplateId: null });
export const blankDefinition = (): TemplateDefinition => ({
  categories: [], fields: [], protocol: [], checklist: [], inspectionIntervalDays: null,
  allowedStatuses: ["pendiente", "asignada", "en_proceso", "resuelta", "reabierta"],
  responsibleRoles: [], resolutionDays: null, notifyOn: [], escalationDays: null,
  requiredDocuments: [], indicators: [], reportSections: [], addOns: [],
});
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const unique = (values: readonly string[]) => new Set(values.map(value => value.toLocaleLowerCase("es"))).size === values.length;
const stringList = (value: unknown, max = 40): value is string[] =>
  Array.isArray(value) && value.length <= max && value.every(item => typeof item === "string"
    && item.trim().length > 0 && item.length <= 120) && unique(value);
const days = (value: unknown): value is number | null =>
  value === null || Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 3650;

export function validateDefinition(value: unknown): string | null {
  if (!value || typeof value !== "object") return "La configuración debe ser un objeto.";
  const v = value as Partial<TemplateDefinition>;
  for (const key of ["categories", "protocol", "checklist", "responsibleRoles", "notifyOn",
    "requiredDocuments", "indicators", "reportSections"] as const) {
    if (!stringList(v[key])) return `Lista no válida o repetida: ${key}.`;
  }
  if (!Array.isArray(v.fields) || v.fields.length > 40 || !unique(v.fields.map(field => field?.id ?? "")))
    return "Los campos deben tener identificadores únicos.";
  for (const field of v.fields) {
    if (!field || typeof field.id !== "string" || !/^[a-z][a-z0-9_]{0,39}$/.test(field.id)
      || typeof field.label !== "string" || !field.label.trim() || field.label.length > 80
      || !["texto", "numero", "fecha", "si_no", "opcion"].includes(field.kind)
      || typeof field.required !== "boolean" || !stringList(field.options, 30)
      || field.kind === "opcion" && !field.options.length) return "Hay un campo personalizado inválido.";
  }
  const statuses = ["pendiente", "asignada", "en_proceso", "resuelta", "reabierta"];
  if (!Array.isArray(v.allowedStatuses) || !v.allowedStatuses.includes("pendiente")
    || !v.allowedStatuses.every(status => typeof status === "string")
    || !unique(v.allowedStatuses) || v.allowedStatuses.some(status => !statuses.includes(status)))
    return "Los estados del flujo no son válidos.";
  if (!days(v.inspectionIntervalDays) || !days(v.resolutionDays) || !days(v.escalationDays))
    return "Los plazos deben ser días enteros no negativos.";
  if (!Array.isArray(v.addOns) || v.addOns.length > 30 || !unique(v.addOns.map(item => item?.id ?? "")))
    return "Las funcionalidades contratables deben ser únicas.";
  for (const addOn of v.addOns) {
    if (!addOn || typeof addOn.id !== "string" || !/^[a-z][a-z0-9_]{0,39}$/.test(addOn.id)
      || typeof addOn.label !== "string" || !addOn.label.trim() || addOn.label.length > 80
      || !(addOn.priceCents === null || Number.isSafeInteger(addOn.priceCents) && addOn.priceCents >= 0)
      || typeof addOn.published !== "boolean" || addOn.published && addOn.priceCents === null)
      return "Funcionalidad contratable inválida o sin tarifa para publicar.";
  }
  return null;
}

export function validateTemplate(template: SectorTemplate, all: readonly SectorTemplate[]): string | null {
  if (!template.name.trim() || !template.sector.trim()) return "Indica nombre y sector.";
  if (template.name.length > 100 || template.sector.length > 100) return "Nombre o sector demasiado largo.";
  if (!Number.isSafeInteger(template.version) || template.version < 1) return "Versión inválida.";
  if (all.some(item => item.id !== template.id && item.familyId === template.familyId
    && item.version === template.version)) return "Esta versión ya existe.";
  const error = validateDefinition(template.definition);
  if (error) return error;
  if (template.published && !template.definition.categories.length)
    return "Añade al menos una categoría antes de publicar.";
  return null;
}
export function validateTemplateTransition(
  before: SectorTemplateState, after: SectorTemplateState,
): string | null {
  for (const old of before.templates) {
    const next = after.templates.find(item => item.id === old.id);
    if (!old.published) continue;
    if (!next) return "Una versión publicada no puede borrarse.";
    if (!next.published) return "Una versión publicada no puede volver a borrador.";
    if (JSON.stringify({ ...old, published: true }) !== JSON.stringify(next))
      return "Una versión publicada es inmutable; crea otra versión.";
  }
  for (const assigned of before.assignments) {
    const next = after.assignments.find(item => item.contractId === assigned.contractId);
    if (next && next.templateId === assigned.templateId
      && JSON.stringify(next.snapshot) !== JSON.stringify(assigned.snapshot))
      return "La configuración pactada de una empresa no puede alterarse sin reasignar una versión.";
  }
  return null;
}

export function reviseTemplate(current: SectorTemplate, all: readonly SectorTemplate[], now: string): SectorTemplate {
  const version = Math.max(...all.filter(item => item.familyId === current.familyId).map(item => item.version), 0) + 1;
  return { ...clone(current), id: `${current.familyId}:v${version}`, version, published: false, createdAt: now };
}
export function duplicateTemplate(current: SectorTemplate, newFamilyId: string, now: string): SectorTemplate {
  return { ...clone(current), id: `${newFamilyId}:v1`, familyId: newFamilyId,
    version: 1, name: `${current.name} · copia`, published: false, createdAt: now };
}
export function assignTemplate(
  contractId: string, template: SectorTemplate, selectedCategories: string[],
  enabledFields: string[], selectedAddOns: string[], at: string,
): CompanyTemplateAssignment {
  if (!contractId || !template.published) throw new Error("Selecciona una plantilla publicada y un espacio DEMO.");
  if (!selectedCategories.length || selectedCategories.some(value => !template.definition.categories.includes(value)))
    throw new Error("Selecciona categorías autorizadas por la plantilla.");
  if (enabledFields.some(value => !template.definition.fields.some(field => field.id === value)))
    throw new Error("Campo no autorizado por la plantilla.");
  if (template.definition.fields.some(field => field.required && !enabledFields.includes(field.id)))
    throw new Error("No se pueden ocultar campos obligatorios.");
  if (selectedAddOns.some(value => !template.definition.addOns.some(addOn =>
    addOn.id === value && addOn.published && addOn.priceCents !== null)))
    throw new Error("La funcionalidad adicional no tiene tarifa publicada.");
  return { contractId, templateId: template.id, familyId: template.familyId,
    version: template.version, selectedCategories: [...new Set(selectedCategories)],
    enabledFields: [...new Set(enabledFields)], selectedAddOns: [...new Set(selectedAddOns)],
    snapshot: clone(template.definition), assignedAt: at };
}

export function validateCustomValues(
  fields: readonly TemplateField[], values: Record<string, string>,
): string | null {
  for (const field of fields) {
    const value = values[field.id]?.trim() ?? "";
    if (field.required && !value) return `Falta el campo obligatorio «${field.label}».`;
    if (value.length > 500) return `El campo «${field.label}» es demasiado largo.`;
    if (value && field.kind === "numero" && !Number.isFinite(Number(value.replace(",", "."))))
      return `«${field.label}» debe ser numérico.`;
    if (value && field.kind === "fecha" && !/^\d{4}-\d{2}-\d{2}$/.test(value))
      return `«${field.label}» debe usar AAAA-MM-DD.`;
    if (value && field.kind === "opcion" && !field.options.includes(value))
      return `La opción de «${field.label}» no existe.`;
    if (value && field.kind === "si_no" && !["sí", "no"].includes(value))
      return `«${field.label}» debe ser sí o no.`;
  }
  return null;
}

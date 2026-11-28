import { z } from "zod";
import { ADMIN_BUSINESS_MODULES } from "./admin-module-catalogue";

const keys = new Set(ADMIN_BUSINESS_MODULES.map(module => module.key));
export const adminModuleKeySchema = z.string().refine(key => keys.has(key), "Módulo no incluido en el catálogo existente");
export const ADMIN_MODULE_STATES = ["complete", "development", "design", "idea", "critical"] as const;
export const ADMIN_MODULE_CRITERIA = ["scope", "implementation", "integration", "tests", "acceptance"] as const;
export const adminModuleStateSchema = z.enum(ADMIN_MODULE_STATES);
export const adminModuleCriterionSchema = z.object({
  status: z.enum(["pending", "pass", "fail"]),
  source: z.string().max(1000),
  detail: z.string().max(2000),
}).strict().superRefine((value, ctx) => {
  if (value.status !== "pending" && (!value.source.trim() || !value.detail.trim()))
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Un criterio evaluado requiere fuente y explicación" });
});
export const adminModuleCriteriaSchema = z.object({
  scope: adminModuleCriterionSchema, implementation: adminModuleCriterionSchema,
  integration: adminModuleCriterionSchema, tests: adminModuleCriterionSchema, acceptance: adminModuleCriterionSchema,
}).strict();
export const adminModuleAssessmentSchema = z.object({
  state: adminModuleStateSchema,
  percent: z.number().min(0).max(100).multipleOf(0.1).nullable(),
  basis: z.enum(["pending", "estimated", "verified"]),
  rationale: z.string().trim().min(12).max(4000),
  evidence: z.array(z.object({ source: z.string().trim().min(1).max(1000), note: z.string().trim().min(1).max(2000), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const date = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "La evidencia requiere una fecha válida") }).strict()).min(1).max(30),
  criteria: adminModuleCriteriaSchema,
}).strict().superRefine((value, ctx) => {
  if ((value.basis === "pending") !== (value.percent === null))
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Por evaluar no tiene porcentaje; una evaluación numérica debe identificar su base" });
  if (value.basis === "verified" && !ADMIN_MODULE_CRITERIA.some(key => value.criteria[key].status === "pass"))
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "El avance verificado requiere criterios acreditados" });
  if ((value.state === "complete" || value.percent === 100) && value.basis === "verified"
    && !ADMIN_MODULE_CRITERIA.every(key => value.criteria[key].status === "pass"))
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "El cierre verificado requiere acreditar alcance, implementación, integración, pruebas y aceptación" });
});
export const adminModuleProgressWriteSchema = z.object({
  assessment: adminModuleAssessmentSchema, expectedRevision: z.number().int().nonnegative(), requestId: z.string().uuid(),
}).strict();
export const adminModuleProgressRecordSchema = z.object({
  module_key: adminModuleKeySchema, assessment: adminModuleAssessmentSchema,
  revision: z.number().int().nonnegative(), updated_at: z.string(), updated_by: z.string().uuid().nullable(),
}).strict();
export type AdminModuleAssessment = z.infer<typeof adminModuleAssessmentSchema>;
export type AdminModuleProgressRecord = z.infer<typeof adminModuleProgressRecordSchema>;
export type AdminModuleProgressWrite = z.infer<typeof adminModuleProgressWriteSchema>;

export function compareAdminModuleProgress(a: { label: string; assessment?: AdminModuleAssessment }, b: { label: string; assessment?: AdminModuleAssessment }) {
  const ap = a.assessment?.percent ?? -1, bp = b.assessment?.percent ?? -1;
  if (ap !== bp) return bp - ap;
  const order: Record<string, number> = { complete: 0, development: 1, critical: 2, design: 3, idea: 4 };
  const status = (order[a.assessment?.state ?? "idea"] ?? 5) - (order[b.assessment?.state ?? "idea"] ?? 5);
  return status || a.label.localeCompare(b.label, "es", { sensitivity: "base" });
}

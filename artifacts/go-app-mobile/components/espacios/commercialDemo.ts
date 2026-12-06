import type { ModuleEconomics } from "../../data/moduleEconomics";
/** Commercial DEMO only. These records never authorize publication or billing. */
export type AreaPlan = {
  id: string; label: string; minM2: number; maxM2: number | null;
  setupCents: number | null; monthlyCents: number | null; annualCents: number | null;
  conditions: string; published: boolean;
};
export type AgreedTerms = {
  planLabel: string; minM2: number; maxM2: number | null;
  setupCents: number; recurringCents: number; cadence: "mensual" | "anual";
  conditions: string; agreedAt: string;
};
export type DemoContract = {
  id: string; clientRef: string; clientKind: "particular" | "empresa"; spaceRef: string;
  planId: string; contractedM2: number; state: "borrador" | "publicado_demo" | "suspendido_demo";
  signedOn: string; renewOn: string | null; expiresOn: string | null;
  costEstimateCents: number | null; agreed: AgreedTerms;
};
export type SpaceUsage = {
  homeId: string; representedM2: number; modelBytes: number | null; textureBytes: number | null;
  transferBytes: number | null; processingMs: number | null; visits: number; incidentBytes: number;
};
export type CommercialDemoState = { version: 2; moduleEconomics?: ModuleEconomics; plans: AreaPlan[]; contracts: DemoContract[]; usage: SpaceUsage };

export const emptyCommercialDemo = (): CommercialDemoState => ({ version: 2, plans: [], contracts: [],
  usage: { homeId: "go-espacios-demo-home", representedM2: 88, modelBytes: null, textureBytes: null,
    transferBytes: null, processingMs: null, visits: 0, incidentBytes: 0 },
});
export function demoMoney(cents: number | null): string {
  return cents === null ? "Sin definir" : `${(cents / 100).toFixed(2).replace(".", ",")} €`;
}
export function parseDemoMoney(value: string): number | null {
  if (!value.trim()) return null;
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}
export function rangesOverlap(a: Pick<AreaPlan, "minM2" | "maxM2">, b: Pick<AreaPlan, "minM2" | "maxM2">): boolean {
  return a.minM2 <= (b.maxM2 ?? Infinity) && b.minM2 <= (a.maxM2 ?? Infinity);
}
export function validatePlan(plan: AreaPlan, others: readonly AreaPlan[]): string | null {
  if (!plan.label.trim()) return "Indica el nombre de la modalidad.";
  if (!Number.isFinite(plan.minM2) || plan.minM2 <= 0 || plan.maxM2 !== null &&
    (!Number.isFinite(plan.maxM2) || plan.maxM2 < plan.minM2)) return "El tramo de superficie no es válido.";
  if (others.some(other => other.id !== plan.id && rangesOverlap(plan, other))) return "El tramo se solapa con otra modalidad.";
  for (const cents of [plan.setupCents, plan.monthlyCents, plan.annualCents]) {
    if (cents !== null && (!Number.isSafeInteger(cents) || cents < 0)) return "Las tarifas deben ser importes no negativos en céntimos.";
  }
  if (plan.published && (plan.setupCents === null || plan.monthlyCents === null && plan.annualCents === null))
    return "Para publicar, configura el pago inicial y una cuota mensual o anual.";
  return null;
}
export function contractable(plan: AreaPlan, areaM2: number, cadence: "mensual" | "anual"): boolean {
  return plan.published && !validatePlan(plan, []) && Number.isFinite(areaM2)
    && areaM2 >= plan.minM2 && (plan.maxM2 === null || areaM2 <= plan.maxM2)
    && (cadence === "mensual" ? plan.monthlyCents : plan.annualCents) !== null;
}
export function snapshotTerms(plan: AreaPlan, cadence: "mensual" | "anual", at: string): AgreedTerms {
  if (!contractable(plan, plan.minM2, cadence)) throw new Error("Modalidad no publicada o sin tarifa completa.");
  return { planLabel: plan.label, minM2: plan.minM2, maxM2: plan.maxM2,
    setupCents: plan.setupCents!, recurringCents: (cadence === "mensual" ? plan.monthlyCents : plan.annualCents)!,
    cadence, conditions: plan.conditions, agreedAt: at };
}
export function theoreticalMargin(contract: DemoContract) {
  const revenueCents = contract.agreed.recurringCents * (contract.agreed.cadence === "mensual" ? 12 : 1)
    + contract.agreed.setupCents;
  return { revenueCents, marginCents: contract.costEstimateCents === null ? null : revenueCents - contract.costEstimateCents };
}

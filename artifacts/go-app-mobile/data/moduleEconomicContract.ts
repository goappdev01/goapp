export const MODULE_PERIODS = [
  "once",
  "monthly",
  "annual",
  "consumption",
] as const;
export type ModulePeriod = (typeof MODULE_PERIODS)[number];
export const MODULE_UNITS = [
  "surface",
  "establishment",
  "user",
  "operation",
  "consumption",
  "other",
] as const;
export type ModuleUnit = (typeof MODULE_UNITS)[number];
export type ModuleOffer = {
  id: string;
  moduleKey: string;
  name: string;
  priceCents: number | null;
  unit: ModuleUnit;
  unitLabel: string;
  period: ModulePeriod;
  active: boolean;
  conditions: string;
};
export type ModuleAgreement = {
  moduleKey: string;
  offer: ModuleOffer;
  catalogRevision: number;
  quantity: number;
  totalCents: number;
  confirmedAt: string;
  simulation: true;
  realEntitlement: false;
};
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
export function validateModuleOffer(p: ModuleOffer): void {
  if (
    !p ||
    ![p.id, p.moduleKey, p.name].every(
      (v) => typeof v === "string" && !!v.trim(),
    ) ||
    typeof p.conditions !== "string" ||
    typeof p.unitLabel !== "string" ||
    typeof p.active !== "boolean" ||
    !MODULE_UNITS.includes(p.unit) ||
    !MODULE_PERIODS.includes(p.period) ||
    (p.unit === "other" && !p.unitLabel.trim()) ||
    (p.priceCents !== null &&
      (!Number.isSafeInteger(p.priceCents) || p.priceCents < 0)) ||
    (p.active && p.priceCents === null)
  )
    throw Error(
      "Indica nombre, precio y unidad válidos antes de activar la modalidad.",
    );
}
export function validateModuleAgreement(a: ModuleAgreement): void {
  if (
    !a ||
    a.simulation !== true ||
    a.realEntitlement !== false ||
    a.moduleKey !== a.offer?.moduleKey ||
    !Number.isSafeInteger(a.catalogRevision) ||
    a.catalogRevision < 0
  )
    throw Error("Las condiciones contratadas no son válidas.");
  validateModuleOffer(a.offer);
  if (
    !a.offer.active ||
    a.offer.priceCents === null ||
    !Number.isFinite(a.quantity) ||
    a.quantity <= 0 ||
    (a.offer.unit !== "surface" && !Number.isSafeInteger(a.quantity)) ||
    !Number.isSafeInteger(a.totalCents) ||
    a.totalCents !== Math.round(a.offer.priceCents * a.quantity) ||
    !Number.isFinite(Date.parse(a.confirmedAt))
  )
    throw Error("Las condiciones contratadas no son válidas.");
}
export function makeModuleAgreement(
  d: { offers: readonly ModuleOffer[]; revision: number },
  moduleKey: string,
  offerId: string,
  quantity: number,
  at: string,
): ModuleAgreement {
  const offer = d.offers.find(
    (p) => p.id === offerId && p.moduleKey === moduleKey && p.active,
  );
  if (!offer)
    throw Error("La modalidad ya no está disponible. Actualiza la selección.");
  validateModuleOffer(offer);
  if (
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    (offer.unit !== "surface" && !Number.isSafeInteger(quantity)) ||
    !Number.isFinite(Date.parse(at))
  )
    throw Error("Indica una cantidad válida para la unidad elegida.");
  const totalCents = Math.round(offer.priceCents! * quantity);
  if (!Number.isSafeInteger(totalCents))
    throw Error("El importe supera el límite admitido.");
  return {
    moduleKey,
    offer: copy(offer),
    catalogRevision: d.revision,
    quantity,
    totalCents,
    confirmedAt: at,
    simulation: true,
    realEntitlement: false,
  };
}

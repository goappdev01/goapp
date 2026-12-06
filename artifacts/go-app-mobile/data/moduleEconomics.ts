import type { RealisticTariff } from "./realisticBookingContract";
import { validateRealisticTariff } from "./realisticBookingContract";
import type { CommercialDemoState } from "../components/espacios/commercialDemo";

export * from "./moduleEconomicContract";
import {
  validateModuleOffer,
  makeModuleAgreement,
  type ModuleOffer,
} from "./moduleEconomicContract";
export type ModuleEconomics = {
  version: 1;
  revision: number;
  offers: ModuleOffer[];
  advancedPlans: RealisticTariff[];
};
export const emptyModuleEconomics = (): ModuleEconomics => ({
  version: 1,
  revision: 0,
  offers: [],
  advancedPlans: [],
});
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
export function economicsOf(s: CommercialDemoState): ModuleEconomics {
  const d = s.moduleEconomics ?? emptyModuleEconomics();
  if (
    d.version !== 1 ||
    !Number.isSafeInteger(d.revision) ||
    d.revision < 0 ||
    !Array.isArray(d.offers) ||
    !Array.isArray(d.advancedPlans) ||
    new Set(d.offers.map((p) => p.id)).size !== d.offers.length ||
    new Set(d.advancedPlans.map((p) => p.id)).size !== d.advancedPlans.length
  )
    throw Error(
      "La configuración económica no es válida. El original se conserva.",
    );
  d.offers.forEach(validateModuleOffer);
  if (d.advancedPlans.some((p) => validateRealisticTariff(p, d.advancedPlans)))
    throw Error(
      "Las tarifas avanzadas no son válidas. El original se conserva.",
    );
  return copy(d);
}
/** Projection over the existing commercial document, not another storage or billing engine. */
export function createModuleEconomics(options: {
  userId: string;
  canRead: () => boolean;
  canManage: () => boolean;
  moduleKeys: () => readonly string[];
  load: () => Promise<CommercialDemoState>;
  update: (
    change: (s: CommercialDemoState) => CommercialDemoState,
  ) => Promise<CommercialDemoState>;
}) {
  let snapshot = emptyModuleEconomics();
  const check = (write = false) => {
    if (
      !options.userId ||
      !options.canRead() ||
      (write && !options.canManage())
    )
      throw Error("Acceso ADMIN requerido para modificar tarifas.");
  };
  const load = async () => {
    check();
    const state = await options.load();
    check();
    snapshot = economicsOf(state);
    return copy(snapshot);
  };
  const change = async (
    expected: number,
    mutate: (d: ModuleEconomics, s: CommercialDemoState) => void,
  ) => {
    check(true);
    const state = await options.update((s) => {
      check(true);
      const d = economicsOf(s);
      if (d.revision !== expected)
        throw Error("Las tarifas han cambiado. Actualiza antes de guardar.");
      mutate(d, s);
      d.revision++;
      economicsOf({ ...s, moduleEconomics: d });
      return { ...s, moduleEconomics: d };
    });
    check(true);
    snapshot = economicsOf(state);
    return copy(snapshot);
  };
  return {
    load,
    getSnapshot: () => {
      check();
      return copy(snapshot);
    },
    saveOffer: (offer: ModuleOffer, revision: number) =>
      change(revision, (d) => {
        validateModuleOffer(offer);
        if (!options.moduleKeys().includes(offer.moduleKey))
          throw Error("El módulo no está registrado.");
        const old = d.offers.find((p) => p.id === offer.id);
        if (old && old.moduleKey !== offer.moduleKey)
          throw Error("No se puede trasladar una tarifa a otro módulo.");
        d.offers = [...d.offers.filter((p) => p.id !== offer.id), copy(offer)];
      }),
    saveAdvanced: (plan: RealisticTariff, revision: number) =>
      change(revision, (d) => {
        if (!options.moduleKeys().includes("espacios"))
          throw Error("El módulo no está registrado.");
        const error = validateRealisticTariff(plan, d.advancedPlans);
        if (error) throw Error(error);
        d.advancedPlans = [
          ...d.advancedPlans.filter((p) => p.id !== plan.id),
          copy(plan),
        ];
      }),
    importAdvanced: (
      plans: RealisticTariff[],
      source: string,
      revision: number,
    ) =>
      change(revision, (d) => {
        for (const p of plans) {
          const id =
            "legacy:" +
            encodeURIComponent(source) +
            ":" +
            encodeURIComponent(p.id);
          if (d.advancedPlans.some((a) => a.id === id)) continue;
          const next = { ...copy(p), id, published: false };
          const error = validateRealisticTariff(next, d.advancedPlans);
          if (error) throw Error("No se puede importar sin revisar: " + error);
          d.advancedPlans.push(next);
        }
      }),
    importCommercial: (revision: number) =>
      change(revision, (d, s) => {
        for (const p of s.plans) {
          const id = "commercial:" + encodeURIComponent(p.id);
          if (d.advancedPlans.some((a) => a.id === id)) continue;
          const next = {
            ...copy(p),
            id,
            published: false,
            components: {
              surfaceCentsPerM2: null,
              reconstructionCents: null,
              storageCents: null,
              maintenanceCents: null,
              updatesCents: null,
            },
          };
          const error = validateRealisticTariff(next, d.advancedPlans);
          if (error)
            throw Error(
              "Revisa la modalidad anterior antes de importar: " + error,
            );
          d.advancedPlans.push(next);
        }
      }),
    agreement: async (
      moduleKey: string,
      offerId: string,
      quantity: number,
      revision: number,
    ) => {
      const d = await load();
      if (d.revision !== revision)
        throw Error(
          "Las condiciones han cambiado. Revísalas antes de confirmar.",
        );
      return makeModuleAgreement(
        d,
        moduleKey,
        offerId,
        quantity,
        new Date().toISOString(),
      );
    },
  };
}
export type ModuleEconomicsController = ReturnType<
  typeof createModuleEconomics
>;

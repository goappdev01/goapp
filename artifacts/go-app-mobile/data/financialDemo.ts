import { emptyFinancialDocument, newFinancialAssumption, financialDocumentSchema, type FinancialDocument } from "@workspace/api-zod";
import { calculatorCatalog } from "./financialRevenueCalculator";

/** No market count is preloaded without a confirmed statistical source. */
export function createFinancialDemoDocument(startYear = new Date().getFullYear()): FinancialDocument {
  const doc = emptyFinancialDocument("Calculadora GO · empresas por país y actividad", startYear);
  const catalog = calculatorCatalog(doc);
  doc.activities = catalog.activities;
  doc.countries = catalog.countries;
  // Capture and price remain editable simulation hypotheses, never company statistics.
  const activityId = "go_peluquerias", countryCode = "ES", id = "demo_ES_go_peluquerias";
  doc.assumptions.push({ ...newFinancialAssumption(id, activityId, countryCode, "REAL", startYear),
    penetrationPct: 5, acquisitionTiming: "start", costsConfirmed: true });
  doc.revenues.push({ id: `fee_${id}`, assumptionId: id, year: 0,
    name: "Cuota mensual hipotética", kind: "monthly", value: 29 });
  return financialDocumentSchema.parse(doc);
}

/** Saves a local, unverified input without accepting an incomplete numeric draft. */
export function updateFinancialDemoMarket(doc: FinancialDocument, activityId: string, countryCode: string, value: number | null): FinancialDocument {
  const catalog = calculatorCatalog(doc);
  const activity = catalog.activities.find(item => item.id === activityId);
  if (!activity || !catalog.countries.some(item => item.code === countryCode)) return doc;
  if (value === null || !Number.isSafeInteger(value) || value < 0 || value > 1e12) return doc;
  const existing = doc.markets.filter(item => item.activityId === activityId && item.countryCode === countryCode)
    .sort((a, b) => b.referenceYear - a.referenceYear)[0];
  if (existing?.sourceId === "go_demo_local" && Object.is(existing.companies, value)) return doc;
  const today = new Date().toISOString().slice(0, 10);
  const sourceId = "go_demo_local";
  const source = { id: sourceId, organization: "GO · ENTRADA MANUAL", url: "https://example.invalid/go-demo-local",
    consultedOn: today, verification: "NO_VERIFICADO" as const, notes: "Cantidad introducida en este dispositivo; sin verificación externa" };
  const market = existing ? { ...existing, companies: value, sourceId, updatedOn: today,
    verification: "NO_VERIFICADO" as const, notes: "Entrada manual de empresas; sin verificación externa de año, código o cobertura" } : {
    activityId, countryCode, referenceYear: doc.startYear, companies: value, unit: activity.unit,
    sourceId, updatedOn: today, verification: "NO_VERIFICADO" as const,
    notes: "Entrada manual de empresas; sin verificación externa de año, código o cobertura",
  };
  return { ...doc, sources: doc.sources.some(item => item.id === sourceId) ? doc.sources : [...doc.sources, source],
    markets: existing ? doc.markets.map(item => item === existing ? market : item) : [...doc.markets, market] };
}

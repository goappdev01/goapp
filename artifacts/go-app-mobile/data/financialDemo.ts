import { emptyFinancialDocument, newFinancialAssumption, financialDocumentSchema, type FinancialDocument, type FinancialScenario } from "@workspace/api-zod";
import { calculatorCatalog, updateRevenueCalculator } from "./financialRevenueCalculator";

/** Unknown markets stay unknown. Percentages and fees are editable simulation hypotheses. */
export function createFinancialDemoDocument(startYear = new Date().getFullYear()): FinancialDocument {
  const doc = emptyFinancialDocument("Calculadora GO · simulación local", startYear);
  const catalog = calculatorCatalog(doc);
  doc.activities = catalog.activities;
  doc.countries = catalog.countries;
  const activityId = "go_peluquerias", countryCode = "ES", id = "demo_ES_go_peluquerias";
  doc.assumptions.push({ ...newFinancialAssumption(id, activityId, countryCode, "REAL", startYear),
    penetrationPct: 5, acquisitionTiming: "start", costsConfirmed: true });
  doc.revenues.push({ id: `fee_${id}`, assumptionId: id, year: 0,
    name: "Cuota ficticia mensual", kind: "monthly", value: 29 });
  return financialDocumentSchema.parse(doc);
}

/** Personal quantity is an existing scenario hypothesis, never an edit to a historical market. Null restores the reference. */
export function updateFinancialDemoMarket(doc: FinancialDocument, activityId: string, countryCode: string, value: number | null, scenario: FinancialScenario = "REAL"): FinancialDocument {
  const catalog = calculatorCatalog(doc);
  const activity = catalog.activities.find(item => item.id === activityId);
  if (!activity || !catalog.countries.some(item => item.code === countryCode)) return doc;
  if (value !== null && (!Number.isSafeInteger(value) || value < 0 || value > 1e12)) return doc;
  const existing = doc.assumptions.find(item => item.activityId === activityId && item.countryCode === countryCode && item.scenario === scenario);
  if ((existing?.marketCompanies ?? null) === value) return doc;
  const next = updateRevenueCalculator(doc, activityId, countryCode, scenario, "share", existing?.penetrationPct ?? null);
  return { ...next, assumptions: next.assumptions.map(item => item.activityId === activityId && item.countryCode === countryCode && item.scenario === scenario ? { ...item, marketCompanies: value } : item) };
}

/** Upgrade old local entries, preserving user quantities and all other scenarios/catalogue entries.
 * The known fictional DEMO rows are removed; they are not statistical references.
 */
export function normalizeFinancialDemoDocument(doc: FinancialDocument): FinancialDocument {
  const legacy = doc.markets.filter(item => item.sourceId === "go_demo_local").sort((a,b) => b.referenceYear-a.referenceYear);
  let next = doc;
  const seen = new Set<string>();
  for (const market of legacy) {
    const key = market.activityId + "|" + market.countryCode;
    if (seen.has(key)) continue; seen.add(key);
    if (next.assumptions.find(item => item.activityId === market.activityId && item.countryCode === market.countryCode && item.scenario === "REAL")?.marketCompanies != null) continue;
    next = updateFinancialDemoMarket(next, market.activityId, market.countryCode, market.companies);
  }
  const markets = next.markets.filter(item => item.sourceId !== "go_demo_local" && item.sourceId !== "go_demo_synthetic");
  return markets.length === next.markets.length ? next : { ...next, markets };
}

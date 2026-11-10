import { supabaseApiRequest } from "./booking";

export type HomeOrigin = { latitude: number; longitude: number };
export type HomeBand = { fromMeters: number; toMeters: number; basisPoints: number; serviceRates: Record<string, number> };
export type HomeRules = { enabled: boolean; origin: HomeOrigin | null; serviceIds: string[]; staffIds: string[]; bands: HomeBand[] };
export type HomeSettings = {
  rules: HomeRules | null; revision: number; routingAvailable: false;
  services: { id: string; label: string }[]; professionals: { id: string; label: string }[];
};

export function readHomeSettings(businessId: string, userId: string): Promise<HomeSettings> {
  return supabaseApiRequest(`/supabase/manage/businesses/${businessId}/home-service`, {}, true, userId);
}

export function saveHomeSettings(businessId: string, userId: string, revision: number, rules: HomeRules): Promise<HomeSettings> {
  return supabaseApiRequest(`/supabase/manage/businesses/${businessId}/home-service`, {
    method: "PUT", body: JSON.stringify({ rules, revision }),
  }, true, userId);
}

export function parseHomeNumber(value: string, precision: number, maximum: number): number | null {
  const parts = /^(\d+)(?:[.,](\d+))?$/.exec(value.trim());
  if (!parts || (parts[2]?.length ?? 0) > precision) return null;
  const result = Number(parts[1]) * 10 ** precision + Number((parts[2] ?? "").padEnd(precision, "0"));
  return Number.isSafeInteger(result) && result <= maximum ? result : null;
}

/** Business coordinates only: country, language and the owner's position are never inputs. */
export type BusinessCoordinates = { latitude: number; longitude: number };
export type TimezoneChange = {
  timezone: string;
  previousTimezone?: string;
  source: "location" | "manual";
  locationKey: string;
  changedAt: string;
};
export type BusinessTimezoneConfig = {
  timezone?: string;
  coordinates?: BusinessCoordinates;
  timezoneHistory?: TimezoneChange[];
};
export type LocationTimezone = { locationKey: string; zones: string[] };

export function ianaTimezone(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim() || value.length > 120) return undefined;
  try {
    const zone = value.trim();
    // Intl also accepts numeric offsets on newer engines; those are not IANA rules.
    if (/^[+-]/.test(zone)) return undefined;
    new Intl.DateTimeFormat("en", { timeZone: zone }).format(0);
    return zone;
  } catch { return undefined; }
}

export function sameTimezone(a: unknown, b: unknown): boolean {
  const left = ianaTimezone(a), right = ianaTimezone(b);
  return !!left && !!right && new Intl.DateTimeFormat("en", { timeZone: left }).resolvedOptions().timeZone
    === new Intl.DateTimeFormat("en", { timeZone: right }).resolvedOptions().timeZone;
}

export function businessLocationKey(point?: BusinessCoordinates): string | undefined {
  if (!point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)
    || Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) return undefined;
  return `${point.latitude},${point.longitude}`;
}

export function deviceTimezone(): string | undefined {
  try { return ianaTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { return undefined; }
}

/** Inject the existing geocoder so this policy has no dependency on GPS or permissions. */
export async function resolveBusinessLocationTimezone(point: BusinessCoordinates,
  reverseGeocode: (point: BusinessCoordinates) => Promise<{ timezone?: string | null }[]>): Promise<LocationTimezone> {
  const locationKey = businessLocationKey(point);
  if (!locationKey) throw new Error("Confirma una ubicación válida del negocio en Ubicación.");
  const addresses = await reverseGeocode({ latitude: point.latitude, longitude: point.longitude });
  const zones: string[] = [];
  for (const address of addresses) {
    const zone = ianaTimezone(address.timezone);
    if (zone && !zones.some(other => sameTimezone(other, zone))) zones.push(zone);
  }
  if (!zones.length) throw new Error("No se pudo determinar la zona de esta ubicación. Puedes continuar y reintentar o usar el ajuste avanzado.");
  return { locationKey, zones };
}

export function businessTimezoneState(config: BusinessTimezoneConfig, location?: LocationTimezone, device?: string) {
  const saved = ianaTimezone(config.timezone), key = businessLocationKey(config.coordinates);
  const zones = location && key && location.locationKey === key ? location.zones.filter(zone => !!ianaTimezone(zone)) : [];
  const suggested = zones.length === 1 ? zones[0] : undefined;
  const conflict = !!saved && !!suggested && !sameTimezone(saved, suggested);
  return { saved, suggested, zones, conflict, ambiguous: zones.length > 1,
    provisional: !saved && !suggested ? ianaTimezone(device) : undefined,
    needsAdjustment: !saved || conflict || zones.length > 1,
    // A valid persisted zone always wins, even while its owner is travelling.
    effective: saved ?? suggested };
}

/** Only a confirmed business location can produce a definitive setting. */
export function businessTimezonePatch(config: BusinessTimezoneConfig, wanted: string, source: TimezoneChange["source"], locationKey: string, now = new Date()) {
  const timezone = ianaTimezone(wanted);
  if (!timezone) throw new Error("Indica una zona IANA válida, por ejemplo America/New_York.");
  if (!locationKey || locationKey !== businessLocationKey(config.coordinates)) throw new Error("Confirma primero la ubicación del negocio en Ubicación. La propuesta del dispositivo no se guarda como definitiva.");
  if (source === "location" && ianaTimezone(config.timezone) && !sameTimezone(config.timezone, timezone))
    throw new Error("La zona guardada se conserva. Revisa el conflicto en Ajuste avanzado.");
  const change: TimezoneChange = { timezone, previousTimezone: ianaTimezone(config.timezone), source, locationKey, changedAt: now.toISOString() };
  return { timezone, timezoneHistory: [...(Array.isArray(config.timezoneHistory) ? config.timezoneHistory : []).slice(-4), change] };
}

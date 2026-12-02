/** Permanent Landing semantics. Role/publication checks stay in their existing policies. */
export const LANDING_INTERNAL_ORBITS = ["mas","settings","bell","list","map","calendar","messages","contacts"] as const;
export const LANDING_SPECIAL_ORBITS = ["shopping-cart","reservations","espacios","admin","help","reminder","calculator","torch","social"] as const;
export function landingOrbitPurpose(key:string):"internal"|"special"|null {
  if((LANDING_INTERNAL_ORBITS as readonly string[]).includes(key))return "internal";
  if((LANDING_SPECIAL_ORBITS as readonly string[]).includes(key))return "special";
  return null; // Coloured primary categories keep their independent meaning and appearance.
}

export const LANDING_INTERNAL_ORBIT_BACKGROUND = "#080810";
export const LANDING_SPECIAL_ORBIT_GRADIENT = ["#FFFFFF", "#F1F4F8", "#DFE5EC"] as const;

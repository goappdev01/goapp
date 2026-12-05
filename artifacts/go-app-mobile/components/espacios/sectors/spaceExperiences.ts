/** Presentation levels of the same GO Espacios product. No grants, prices or separate data stores. */
export const SPACE_EXPERIENCE_CONFIG_VERSION = 1;
export type SpaceExperience = "simple" | "advanced";
export const PROMOTER_EXPERIENCES = [
  {
    id: "simple",
    label: "OPCIÓN SIMPLE",
    color: "#B78A20",
    audience: "existing_module_access",
    entry: "existing_spaces",
  },
  {
    id: "advanced",
    label: "OPCIÓN AVANZADA",
    color: "#245f91",
    audience: "admin",
    entry: "sector_workspace",
  },
] as const;
/** Future ADMIN publication must use the central module registry and server grants. Not an activation flag. */
export const SPACE_EXPERIENCE_PUBLICATION = {
  sectorId: "promotoras",
  defaultExperience: "simple",
  advancedAudience: "admin",
  centralPublicationRequiredForCustomers: true,
} as const;

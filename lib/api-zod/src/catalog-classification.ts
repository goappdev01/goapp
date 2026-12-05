export type CatalogEntryKind = "product" | "service";
/** Activity IDs, never a business name or model guess, define the default import contract. */
export function catalogKindForActivity(sectorId?: string | null, subId?: string | null): CatalogEntryKind {
  return sectorId === "alimentacion" || sectorId === "restauracion" || ["restaurante", "cafeteria", "bar", "terraza", "comida_rapida", "confiteria", "heladeria"].includes(subId ?? "")
    ? "product" : "service";
}

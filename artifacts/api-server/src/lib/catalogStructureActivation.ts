/** Explicit activation only after the reviewed SQL and recovery checks are authorized.
 * Code publication must keep existing catalogue/booking RPC contracts usable without it.
 */
export const catalogStructureEditorEnabled = () => process.env.GO_CATALOG_STRUCTURE_EDITOR_ENABLED === "true";

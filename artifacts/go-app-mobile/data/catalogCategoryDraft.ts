/** Transient presentation state only. Saving still uses the existing atomic catalogue contract. */
export type CatalogOrganizationRow = {
  id: string; name: string; description: string; price: number; variant: string;
  expectedCategory: string; category: string; confirmed: boolean;
};
export type CatalogDraftGroup = { id: string; name: string; tone: number; rows: CatalogOrganizationRow[] };
export type CatalogDrop = { categoryId: string; beforeId: string | null };
export type CatalogRect = { x: number; y: number; width: number; height: number };
export type CatalogTargetRect = CatalogRect & { id: string; categoryId: string; kind: "product" | "category" };
const key = (name: string) => name.normalize("NFKC").trim().toLocaleLowerCase("es");

export function catalogDraftGroups(rows: readonly CatalogOrganizationRow[]): CatalogDraftGroup[] {
  const ids = new Set<string>();
  const groups: CatalogDraftGroup[] = [];
  for (const row of rows) {
    if (ids.has(row.id)) throw new Error("Hay productos repetidos. Vuelve a abrir el catálogo.");
    ids.add(row.id);
    const name = row.category.trim() || "Pendiente de revisar";
    let group = groups.at(-1);
    if (!group || key(group.name) !== key(name)) {
      group = { id: `category:${row.id}`, name, tone: groups.length % 6, rows: [] };
      groups.push(group);
    }
    group.rows.push(row);
  }
  return groups;
}

export function catalogDraftRows(groups: readonly CatalogDraftGroup[]): CatalogOrganizationRow[] {
  return groups.flatMap(group => group.rows.map(row => ({ ...row, category: group.name.trim() })));
}

export function renameCatalogDraftGroup(groups: CatalogDraftGroup[], id: string, value: string): CatalogDraftGroup[] {
  const name = value.trim();
  if (!name || name.length > 80) throw new Error("Escribe un nombre de categoría de 1 a 80 caracteres.");
  if (groups.some(group => group.id !== id && key(group.name) === key(name))) throw new Error("Ya existe esa categoría.");
  return groups.map(group => group.id === id ? { ...group, name } : group);
}

export function moveCatalogDraftProduct(groups: CatalogDraftGroup[], productId: string, target: CatalogDrop): CatalogDraftGroup[] {
  const source = groups.find(group => group.rows.some(row => row.id === productId));
  const destination = groups.find(group => group.id === target.categoryId);
  if (!source || !destination || target.beforeId === productId) return groups;
  const item = source.rows.find(row => row.id === productId)!;
  const next = groups.map(group => {
    if (group.id !== source.id && group.id !== destination.id) return group;
    const rows = group.rows.filter(row => row.id !== productId);
    if (group.id === destination.id) {
      const before = target.beforeId === null ? rows.length : rows.findIndex(row => row.id === target.beforeId);
      if (before < 0) return group; // A disappeared destination must never drop an item silently.
      rows.splice(before, 0, item);
    }
    return { ...group, rows };
  });
  if (next.flatMap(group => group.rows).length !== groups.flatMap(group => group.rows).length) return groups;
  return next.every((group, i) => group.rows.every((row, j) => row.id === groups[i].rows[j]?.id) && group.rows.length === groups[i].rows.length) ? groups : next;
}

export function moveCatalogDraftGroup(groups: CatalogDraftGroup[], id: string, beforeId: string | null): CatalogDraftGroup[] {
  const source = groups.find(group => group.id === id);
  if (!source || beforeId === id) return groups;
  const next = groups.filter(group => group.id !== id);
  const index = beforeId === null ? next.length : next.findIndex(group => group.id === beforeId);
  if (index < 0) return groups;
  next.splice(index, 0, source);
  return next.every((group, i) => group.id === groups[i].id) ? groups : next;
}

/** Use measured, wrapped rows. Targets are IDs, never stale indices from a previous layout. */
export function catalogProductDrop(rects: readonly CatalogTargetRect[], x: number, y: number, sourceId: string): CatalogDrop | null {
  const groups = rects.filter(rect => rect.kind === "category" && x >= rect.x - 12 && x <= rect.x + rect.width + 12);
  const category = groups.find(rect => y >= rect.y && y <= rect.y + rect.height);
  if (!category) return null;
  const items = rects.filter(rect => rect.kind === "product" && rect.categoryId === category.id && rect.id !== sourceId)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: CatalogTargetRect[][] = [];
  for (const item of items) {
    const line = lines.at(-1);
    if (line && Math.abs(line[0].y - item.y) < 10) line.push(item); else lines.push([item]);
  }
  for (const line of lines) {
    if (y > Math.max(...line.map(rect => rect.y + rect.height))) continue;
    const before = line.find(rect => x < rect.x + rect.width / 2);
    if (before) return { categoryId: category.id, beforeId: before.id };
    const last = items.indexOf(line.at(-1)!);
    return { categoryId: category.id, beforeId: items[last + 1]?.id ?? null };
  }
  return { categoryId: category.id, beforeId: null };
}

export function catalogCategoryDrop(rects: readonly CatalogTargetRect[], y: number, sourceId: string): string | null {
  const groups = rects.filter(rect => rect.kind === "category" && rect.id !== sourceId).sort((a, b) => a.y - b.y);
  return groups.find(rect => y < rect.y + rect.height / 2)?.id ?? null;
}

export function catalogDragScroll(y: number, top: number, height: number, offset: number, contentHeight: number): number {
  if (height <= 0) return offset;
  const edge = Math.min(64, height / 4);
  const distance = y < top + edge ? -Math.min(1, (top + edge - y) / edge)
    : y > top + height - edge ? Math.min(1, (y - top - height + edge) / edge) : 0;
  return Math.max(0, Math.min(Math.max(0, contentHeight - height), offset + distance * 16));
}

/** Merge a proposal into the draft without changing product data or discarding unsuggested rows. */
export function applyCatalogDraftSuggestions(groups: CatalogDraftGroup[], suggestions: readonly { id: string; category: string }[]): CatalogDraftGroup[] {
  const byId = new Map(suggestions.map(row => [row.id, row.category.trim()]));
  const rows = catalogDraftRows(groups), ids = new Set(rows.map(row => row.id));
  if (byId.size !== suggestions.length || suggestions.some(row => !ids.has(row.id) || !row.category.trim() || row.category.length > 80))
    throw new Error("La propuesta cambió. No se guardó nada.");
  const next: CatalogDraftGroup[] = [];
  const byName = new Map<string, CatalogDraftGroup>();
  for (const row of rows) {
    const name = byId.get(row.id) ?? row.category;
    const normalized = key(name);
    let group = byName.get(normalized);
    if (!group) {
      const previous = groups.find(value => key(value.name) === normalized);
      group = { id: previous?.id ?? `suggestion:${row.id}`, name, tone: previous?.tone ?? next.length % 6, rows: [] };
      next.push(group); byName.set(normalized, group);
    }
    group.rows.push({ ...row, category: name });
  }
  return next;
}

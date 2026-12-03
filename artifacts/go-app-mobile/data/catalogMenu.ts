import type { BookableItem } from "./booking";

export type CatalogMenuOrder = {
  menuSectionOrder: number;
  menuItemOrder: number;
  menuSourceOrder: number;
};

/** Assign stable positions to consecutive sections without alphabetizing the source. */
export function assignCatalogMenuOrder<T extends { category?: string }>(rows: readonly T[]): (T & CatalogMenuOrder)[] {
  let sectionOrder = -1;
  let lastCategory: string | undefined;
  let itemOrder = 0;
  return rows.map((row, menuSourceOrder) => {
    const category = (row.category ?? "").trim();
    const categoryKey = normalized(category);
    if (sectionOrder < 0 || categoryKey !== lastCategory) {
      sectionOrder += 1;
      itemOrder = 0;
      lastCategory = categoryKey;
    }
    return { ...row, menuSectionOrder: sectionOrder, menuItemOrder: itemOrder++, menuSourceOrder };
  });
}
type MenuItem = Pick<BookableItem, "id" | "title" | "catalogMetadata">;
/** Old saved classifications are protected until the owner explicitly edits them. */
export function catalogCategoryConfirmed(item: MenuItem): boolean {
  return item.catalogMetadata?.categoryConfirmed === true || item.catalogMetadata?.categoryConfirmed !== false
    && typeof item.catalogMetadata?.category === "string" && !!item.catalogMetadata.category.trim();
}
export type CatalogMenuSection<T extends MenuItem = BookableItem> = { category: string; order: number; items: T[] };

function safeOrder(value: unknown): number | undefined {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 10000 ? Number(value) : undefined;
}
function categoryName(item: MenuItem): string {
  const value = item.catalogMetadata?.category;
  return typeof value === "string" && value.trim() ? value.trim() : "Sin categoría";
}
function normalized(value: string): string { return value.normalize("NFKC").trim().toLocaleLowerCase("es"); }

/** Groups public products in their saved section/item order; old rows retain query order. */
export function groupCatalogMenuProducts<T extends MenuItem>(items: readonly T[]): CatalogMenuSection<T>[] {
  type Entry = { item: T; sourceIndex: number; legacyPosition: number; sectionOrder?: number; itemOrder?: number; sourceOrder?: number };
  type Group = { key: string; category: string; order: number; firstIndex: number; entries: Entry[] };
  const groups = new Map<string, Group>();
  const explicitOrderByCategory = new Map<string, number>();
  items.forEach(item => {
    const order = safeOrder(item.catalogMetadata?.menuSectionOrder);
    const key = normalized(categoryName(item));
    if (order !== undefined && (!explicitOrderByCategory.has(key) || order < explicitOrderByCategory.get(key)!))
      explicitOrderByCategory.set(key, order);
  });
  items.forEach((item, sourceIndex) => {
    const category = categoryName(item);
    const meta = item.catalogMetadata ?? {};
    const storedSectionOrder = safeOrder(meta.menuSectionOrder);
    // If an older row has no section slot but a newer row established one for
    // the same category, merge it into that section instead of showing a second
    // heading. Its item order remains the stable order from the old query.
    const sectionOrder = storedSectionOrder ?? explicitOrderByCategory.get(normalized(category));
    const itemOrder = safeOrder(meta.menuItemOrder);
    const sourceOrder = safeOrder(meta.menuSourceOrder);
    const key = sectionOrder === undefined ? `legacy:${normalized(category)}` : `section:${sectionOrder}:${normalized(category)}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, category, order: sectionOrder ?? sourceOrder ?? sourceIndex, firstIndex: sourceIndex, entries: [] };
      groups.set(key, group);
    }
    group.entries.push({ item, sourceIndex, legacyPosition: group.entries.length, sectionOrder, itemOrder, sourceOrder });
  });
  return [...groups.values()]
    .sort((a, b) => a.order - b.order || a.firstIndex - b.firstIndex)
    .map(group => {
      const lastKnownPosition = Math.max(-1, ...group.entries.map(entry => entry.itemOrder ?? entry.sourceOrder ?? -1));
      return {
        category: group.category,
        order: group.order,
        items: group.entries.sort((a, b) => {
          const left = a.itemOrder ?? a.sourceOrder ?? lastKnownPosition + 1 + a.legacyPosition;
          const right = b.itemOrder ?? b.sourceOrder ?? lastKnownPosition + 1 + b.legacyPosition;
          return left - right || a.sourceIndex - b.sourceIndex;
        }).map(entry => entry.item),
      };
    });
}

/**
 * Places reviewed import rows after existing items in a matching section and
 * appends genuinely new sections after the saved menu. The source order within
 * each imported section is preserved; no existing classification is changed.
 */
export function assignCatalogMenuImportOrder<T extends { category?: string }>(
  rows: readonly T[], existing: readonly MenuItem[],
): (T & CatalogMenuOrder)[] {
  const incoming = assignCatalogMenuOrder(rows);
  const sections = groupCatalogMenuProducts(existing);
  const existingByCategory = new Map<string, CatalogMenuSection<MenuItem>[]>();
  for (const section of sections) {
    const key = normalized(section.category);
    const matches = existingByCategory.get(key) ?? [];
    matches.push(section);
    existingByCategory.set(key, matches);
  }
  let nextSection = Math.max(-1, ...sections.map(section => section.order)) + 1;
  let nextSource = Math.max(-1, ...existing.map(item => safeOrder(item.catalogMetadata?.menuSourceOrder) ?? -1)) + 1;
  const sectionByIncomingOrder = new Map<number, { order: number; nextItem: number }>();
  const usedExistingSections = new Map<string, number>();
  return incoming.map((row, index) => {
    let target = sectionByIncomingOrder.get(row.menuSectionOrder);
    if (!target) {
      const key = normalized((row.category ?? "").trim() || "Sin categoría");
      const matches = existingByCategory.get(key) ?? [];
      const used = usedExistingSections.get(key) ?? 0;
      const current = matches[used];
      if (current) usedExistingSections.set(key, used + 1);
      target = current
        ? { order: current.order, nextItem: Math.max(-1, ...current.items.map(item => safeOrder(item.catalogMetadata?.menuItemOrder) ?? -1)) + 1 }
        : { order: nextSection++, nextItem: 0 };
      sectionByIncomingOrder.set(row.menuSectionOrder, target);
    }
    if (target.order > 10000 || target.nextItem > 10000 || nextSource + index > 10000)
      throw new Error("El orden de la carta ha alcanzado su límite. Revisa las secciones existentes antes de importar.");
    return { ...row, menuSectionOrder: target.order, menuItemOrder: target.nextItem++, menuSourceOrder: nextSource + index };
  });
}

import {
  shoppingEstimate, shoppingName, shoppingPresentationPrice, shoppingSubtotal, validateShopping,
  type ShoppingDocument,
} from "./shoppingNote";

export type PrivateShoppingComparisonLine = {
  itemId: string;
  observationId?: string;
  observedOn?: string;
  currency?: string;
  subtotal?: number;
};
export type PrivateShoppingBasket = {
  store: string;
  status: "empty" | "incomplete" | "mixed_currencies" | "complete_private";
  selectedItemsCount: number;
  pricedItemsCount: number;
  missingItemIds: string[];
  coverage: number;
  totals: Record<string, number>;
  observedFrom?: string;
  observedTo?: string;
  lines: PrivateShoppingComparisonLine[];
};
export type PrivateShoppingComparison = {
  basis: "private_list_observations";
  publicationAvailable: false;
  rankingAvailable: false;
  baskets: PrivateShoppingBasket[];
};

/**
 * Read-only projection of existing private records. Store text is a user's label,
 * never a verified branch, GPS evidence, stock availability or an official price.
 * This does not publish observations or infer a cheapest store from partial data.
 */
export function comparePrivateShoppingBaskets(doc: ShoppingDocument, stores: readonly string[]): PrivateShoppingComparison {
  validateShopping(doc);
  if (!Array.isArray(stores) || stores.some(store => typeof store !== "string")) {
    throw Error("Selecciona los establecimientos que quieres comparar.");
  }
  const unique = new Map<string, string>();
  for (const raw of stores) {
    const store = raw.trim(), key = shoppingName(store);
    if (key && key !== "sin supermercado" && !unique.has(key)) unique.set(key, store);
  }
  const selected = doc.items.filter(item => item.selected);
  const baskets = [...unique.values()].map((store): PrivateShoppingBasket => {
    // Use the canonical price selector, presentation checks and decimal engine.
    // Never change doc.store, the active list, quantities or observed prices.
    const estimate = shoppingEstimate({ ...doc, store });
    const lines = selected.map((item): PrivateShoppingComparisonLine => {
      const price = shoppingPresentationPrice(item, store), subtotal = shoppingSubtotal(item, store);
      const known = subtotal.amount !== undefined && Object.hasOwn(estimate.totals, subtotal.currency);
      return { itemId: item.id,
        ...(price ? { observationId: price.id, observedOn: price.observedOn, currency: price.currency } : {}),
        ...(known ? { subtotal: subtotal.amount } : {}),
      };
    });
    const missingItemIds = lines.filter(line => line.subtotal === undefined).map(line => line.itemId);
    const pricedItemsCount = lines.length - missingItemIds.length;
    const dates = lines.filter(line => line.subtotal !== undefined && line.observedOn).map(line => line.observedOn!).sort();
    return { store, selectedItemsCount: selected.length, pricedItemsCount, missingItemIds,
      coverage: selected.length ? pricedItemsCount / selected.length : 0,
      status: !selected.length ? "empty" : missingItemIds.length ? "incomplete"
        : Object.keys(estimate.totals).length > 1 ? "mixed_currencies" : "complete_private",
      totals: estimate.totals, lines,
      ...(dates.length ? { observedFrom: dates[0], observedTo: dates.at(-1)! } : {}),
    };
  });
  // Preserve the explicit selection order. Even complete private observations
  // are not live offers, commercial availability or a purchasing recommendation.
  return { basis: "private_list_observations", publicationAvailable: false, rankingAvailable: false, baskets };
}

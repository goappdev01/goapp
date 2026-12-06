import { getBookableItems, type BookableItem } from './booking';
import { quoteCatalog, type CatalogQuote } from './catalogAssociations';
import { groupCatalogMenuProducts } from './catalogMenu';

/** Read the existing published catalogue; never promote local drafts or services. */
const publishedProduct = (item: BookableItem, businessId: string) => item.businessId === businessId
  && item.catalogKind === 'product' && item.active && item.visible
  && item.catalogMetadata?.archived !== true && item.catalogMetadata?.archived !== 'true';
export async function loadRestaurantMenu(businessId: string): Promise<BookableItem[]> {
  return (await getBookableItems(businessId, true)).filter(item => publishedProduct(item,businessId));
}
export const restaurantMenuSections = groupCatalogMenuProducts;
export type RestaurantMenuEstimate = { state: 'estimate'; confirmed: false; paid: false; quote: CatalogQuote };

/** This is only an estimate from the common server quote, never an order/payment. */
export async function estimateRestaurantMenu(businessId: string, products: readonly BookableItem[], selectedIds: readonly string[]): Promise<RestaurantMenuEstimate> {
  if (!selectedIds.length || new Set(selectedIds).size !== selectedIds.length
    || selectedIds.some(id => !products.some(item => item.id === id && publishedProduct(item,businessId)))) throw Error('Revisa los productos seleccionados.');
  const quote = await quoteCatalog(businessId, [...selectedIds]);
  if (!quote.ready || quote.serviceIds.length || quote.lines.some(line => line.kind !== 'product')
    || !/^[A-Z]{3}$/.test(quote.currency) || !Number.isFinite(quote.totalPrice) || quote.totalPrice < 0
    || quote.lines.some(line => !Number.isFinite(line.charge) || line.charge < 0 || line.currency !== quote.currency))
    throw Error('No se pudo calcular el presupuesto de estos productos. Puedes continuar sin seleccionarlos.');
  return { state: 'estimate', confirmed: false, paid: false, quote };
}

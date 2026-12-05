/** Shared contract for GO Espacios, GO IA and GO Compras. No provider credentials or purchases. */
import { shoppingSubtotal, type ShoppingItem } from '../shoppingNote';

export type SolutionScope = { userId: string; organizationId: string | null; spaceId: string; incidentId: string; versionId: string };
export type UsualProvider = { id: string; name: string; website?: string; preferences: string };
export type SolutionResource = { id: string; kind: 'material' | 'tool' | 'professional'; name: string; requirements: string; quantity: number; unit: string };
export type ProductOffer = {
  id: string; resourceId: string; product: string; characteristics: string; supplier: string;
  quantity: number; unitPrice: number | null; currency: string; shipping: number | null;
  availability: string | null; delivery: string | null; url: string | null;
  source: string; observedAt: string; evidence: 'manual' | 'connector' | 'demonstration';
  affiliate: boolean;
};
export type IncidentSolution = {
  id: string; title: string; description: string; origin: 'manual' | 'go-ai-reviewed' | 'demonstration';
  resources: SolutionResource[]; offers: ProductOffer[]; selectedOfferIds: string[];
  budget: string; management: string; deadline: string | null; createdAt: string;
};
export type SolutionFile = {
  version: 1; scope: SolutionScope; revision: number; proposals: IncidentSolution[];
  shoppingLinks?: {listId:string;operationId:string;attribution:import('./goSolutionCommercial').SolutionShoppingAttribution}[];
  selectedId: string | null; confirmed: { at: string; userId: string; solutionId: string } | null;
};
export type CommercialSearchRequest = { resource: SolutionResource; providers: UsualProvider[]; country: string };
/** Server implementations must enforce consent, tenant access, provenance and affiliate disclosure. */
export interface CommercialSearchConnector {
  id: string;
  search(request: CommercialSearchRequest, signal?: AbortSignal): Promise<ProductOffer[]>;
}
export const commercialConnection = { available: false, reason: 'Pendiente de servicio autorizado por Nelson' } as const;
export const solutionId = () => `sol_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
export const newSolutionFile = (scope: SolutionScope): SolutionFile => ({ version: 1, scope, revision: 0, proposals: [], selectedId: null, confirmed: null });
export const sameSolutionScope = (a: SolutionScope, b: SolutionScope) =>
  a.userId === b.userId && a.organizationId === b.organizationId && a.spaceId === b.spaceId && a.incidentId === b.incidentId && a.versionId === b.versionId;
export function safeCommercialUrl(value: string) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error('Usa un enlace web sin credenciales.');
  return url.href;
}
export function offerTotal(offer: ProductOffer) {
  if (offer.unitPrice === null) return { subtotal: null, total: null };
  // Use PC2's canonical GO Compras arithmetic. Quantities are whole presentations, not inferred measures.
  const item: ShoppingItem = { id: offer.id, name: offer.product, revision: 0, category: 'other', quantity: offer.quantity,
    unit: 'unidades', bought: false, usual: false, selected: true, order: 0, notes: '',
    prices: [{ id: offer.id, store: offer.supplier, price: offer.unitPrice, currency: offer.currency,
      observedOn: offer.observedAt, purchaseUnit: 'unidades', perPresentation: true, brand: '', format: '' }] };
  // GO Compras requires positive observations; an explicitly free solution offer is still a known zero.
  const subtotal = offer.unitPrice === 0 ? 0 : shoppingSubtotal(item).amount ?? null;
  return { subtotal, total: subtotal === null || offer.shipping === null ? null : Math.round((subtotal + offer.shipping + Number.EPSILON) * 100) / 100 };
}
export function validateOffer(offer: ProductOffer) {
  if (!offer.id || !offer.resourceId || !offer.product.trim() || !offer.supplier.trim() || !offer.source.trim()
    || !Number.isSafeInteger(offer.quantity) || offer.quantity < 1 || offer.quantity > 1e6
    || !/^[A-Z]{3}$/.test(offer.currency) || !Number.isFinite(Date.parse(offer.observedAt))
    || new Date(offer.observedAt).toISOString().slice(0, 10) !== offer.observedAt.slice(0, 10)
    || !['manual', 'connector', 'demonstration'].includes(offer.evidence)
    || typeof offer.affiliate !== 'boolean'
    || [offer.unitPrice, offer.shipping].some(n => n !== null && (!Number.isFinite(n) || n < 0 || n > 1e9)))
    throw Error('Revisa producto, cantidad, precio, fecha y fuente.');
  if (offer.url) safeCommercialUrl(offer.url);
  if (offer.affiliate && !offer.url) throw Error('El enlace remunerado necesita una dirección verificable.');
}
export function validateSolutionFile(file: SolutionFile, scope: SolutionScope) {
  if (file.version !== 1 || !sameSolutionScope(file.scope, scope) || !Number.isSafeInteger(file.revision) || file.revision < 0
    || !Array.isArray(file.proposals)) throw Error('No se pudo verificar el registro. Los datos se conservan.');
  if(file.shoppingLinks?.some(link=>!link.listId||!link.operationId||link.attribution.userId!==scope.userId
    ||link.attribution.organizationId!==scope.organizationId||link.attribution.spaceId!==scope.spaceId||link.attribution.incidentId!==scope.incidentId
    ||link.attribution.modelVersionId!==scope.versionId))throw Error('No se pudo verificar el vínculo con Compras.');
  const ids = new Set<string>();
  for (const p of file.proposals) {
    if (!p.id || ids.has(p.id) || !p.title.trim() || !['manual', 'go-ai-reviewed', 'demonstration'].includes(p.origin)
      || !Array.isArray(p.resources) || !Array.isArray(p.offers) || !Array.isArray(p.selectedOfferIds)
      || p.resources.some(r => !r.id || !r.name.trim() || !['material', 'tool', 'professional'].includes(r.kind)
        || !Number.isFinite(r.quantity) || r.quantity <= 0)
      || p.deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(p.deadline) || new Date(p.deadline+'T12:00:00Z').toISOString().slice(0,10) !== p.deadline))
      throw Error('Revisa los datos de la solución. El borrador se conserva.');
    ids.add(p.id);
    if (new Set(p.resources.map(r => r.id)).size !== p.resources.length) throw Error('Hay recursos repetidos.');
    const offers = new Set<string>();
    for (const o of p.offers) { validateOffer(o); if (offers.has(o.id) || !p.resources.some(r => r.id === o.resourceId)) throw Error('El producto no corresponde al material.'); offers.add(o.id); }
    if (new Set(p.selectedOfferIds).size !== p.selectedOfferIds.length || p.selectedOfferIds.some(id => !offers.has(id))) throw Error('Revisa la selección de productos.');
  }
  if (file.selectedId && !ids.has(file.selectedId) || file.confirmed && (file.confirmed.userId !== scope.userId
    || file.confirmed.solutionId !== file.selectedId || !Number.isFinite(Date.parse(file.confirmed.at))))
    throw Error('No se pudo verificar la solución elegida.');
}
/** Explicit sample, never an AI response, technical diagnosis or real commercial offer. */
export function demonstrationSolution(): IncidentSolution {
  const materialId = solutionId();
  return { id: solutionId(), title: 'Ejemplo · revisión y reparación', description: 'Ejemplo para recorrer el flujo. Un profesional debe valorar la avería antes de ejecutar trabajos.',
    origin: 'demonstration', resources: [
      { id: materialId, kind: 'material', name: 'Material compatible con la superficie', requirements: 'Confirmar material y acabado tras inspección', quantity: 1, unit: 'presentación por determinar' },
      { id: solutionId(), kind: 'tool', name: 'Herramientas adecuadas a la reparación', requirements: 'Determinar por el profesional', quantity: 1, unit: 'equipo' },
      { id: solutionId(), kind: 'professional', name: 'Profesional cualificado', requirements: 'Valorar causa, seguridad y alcance', quantity: 1, unit: 'intervención' },
    ], offers: ['A', 'B'].map(label => ({ id: solutionId(), resourceId: materialId,
      product: 'Material pendiente de especificar', characteristics: 'Ejemplo sin especificación comercial',
      supplier: `Proveedor de ejemplo ${label}`, quantity: 1, unitPrice: null, currency: 'EUR', shipping: null,
      availability: null, delivery: null, url: null, source: 'Ejemplo de demostración, sin oferta real',
      observedAt: new Date().toISOString(), evidence: 'demonstration' as const, affiliate: false })),
    selectedOfferIds: [], budget: '', management: '', deadline: null, createdAt: new Date().toISOString() };
}
export function solutionAiPrompt(title: string, description: string) {
  return `Propón soluciones alternativas para esta incidencia: ${title}. ${description}. Indica materiales, herramientas, profesionales, riesgos y comprobaciones previas. No inventes precios, disponibilidad ni enlaces. La propuesta requiere revisión y confirmación; no ejecutes compras ni gestiones.`;
}

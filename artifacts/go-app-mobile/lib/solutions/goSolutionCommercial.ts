/** Prepared ports only: no API, purchase, subscription or permission mutation is performed here. */
import { shoppingEditor, isShoppingQuantity, shoppingName, SHOPPING_UNITS,
  type ShoppingOperation, type ShoppingUnit } from '../shoppingNote';
import type { TaskScope } from '../goTaskReminders';
import type { SolutionResource, SolutionScope } from './solutionContract';

export const GO_SOLUTION_COMMERCIAL_MODES = ['incluido_profesional', 'independiente', 'complementario'] as const;
export type GoSolutionCommercialMode = typeof GO_SOLUTION_COMMERCIAL_MODES[number];
export type GoSolutionCommercialIntent = {
  version: 1; mode: GoSolutionCommercialMode; configuredByUserId: string; organizationId: string | null;
  configuredAt: string; activation: 'pending_central_authorization'; enabled: false; billingEnabled: false;
};
/** Implemented only by an authenticated central gateway after Nelson approves the module contract.
 * Never construct this evidence from local preferences, publication stages or commercial demo plans. */
export type CentralGoCommercialEvidence = Readonly<{
  authority: 'central_go_contracts'; verified: true; userId: string; organizationId: string | null;
  mode: GoSolutionCommercialMode; contractId: string; contractStatus: 'active' | 'suspended' | 'expired';
  canExecuteGo: boolean; checkedAt: string; validUntil: string;
}>;
export type GoSolutionCommercialDecision = {
  mayRequestExecution: boolean; authority: 'none' | 'central_go_contracts';
  reason: 'central_confirmation_required' | 'central_scope_mismatch' | 'central_permission_denied' | 'central_evidence_expired' | 'central_authorized';
  billingEnabled: false;
};
const identifier = (value: string, label: string) => {
  if (typeof value !== 'string' || !value.trim() || value.length > 240) throw Error(`Revisa ${label}.`);
  return value;
};
const instant = (value: string) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const modeValid = (mode: unknown): mode is GoSolutionCommercialMode => GO_SOLUTION_COMMERCIAL_MODES.includes(mode as GoSolutionCommercialMode);

/** An ADMIN configuration intent cannot itself enable GO or authorize a commercial contract. */
export function prepareGoSolutionCommercialIntent(input: {
  mode: GoSolutionCommercialMode; userId: string; organizationId: string | null;
  configuredAt: string; verifiedAdmin: boolean;
}): GoSolutionCommercialIntent {
  if (input.verifiedAdmin !== true || !modeValid(input.mode) || !instant(input.configuredAt))
    throw Error('Se necesita administración verificada para preparar la modalidad.');
  identifier(input.userId, 'la cuenta'); if (input.organizationId !== null) identifier(input.organizationId, 'la organización');
  return { version: 1, mode: input.mode, configuredByUserId: input.userId, organizationId: input.organizationId,
    configuredAt: input.configuredAt, activation: 'pending_central_authorization', enabled: false, billingEnabled: false };
}

/** Projects verified central evidence; the real engine must still revalidate authorization for EACH execution. */
export function goSolutionCommercialDecision(intent: GoSolutionCommercialIntent, currentUserId: string,
  evidence: CentralGoCommercialEvidence | null | undefined, now: string): GoSolutionCommercialDecision {
  const blocked = (reason: GoSolutionCommercialDecision['reason']): GoSolutionCommercialDecision =>
    ({ mayRequestExecution: false, authority: 'none', reason, billingEnabled: false });
  if (!evidence || evidence.authority !== 'central_go_contracts' || evidence.verified !== true)
    return blocked('central_confirmation_required');
  if (intent.version !== 1 || !modeValid(intent.mode) || !currentUserId?.trim()
    || intent.organizationId === null && intent.configuredByUserId !== currentUserId || evidence.userId !== currentUserId
    || evidence.organizationId !== intent.organizationId || evidence.mode !== intent.mode)
    return blocked('central_scope_mismatch');
  if (!evidence.contractId?.trim() || evidence.contractStatus !== 'active' || evidence.canExecuteGo !== true)
    return blocked('central_permission_denied');
  if (!instant(now) || !instant(evidence.checkedAt) || !instant(evidence.validUntil)
    || Date.parse(evidence.checkedAt) > Date.parse(now) || Date.parse(evidence.validUntil) <= Date.parse(now))
    return blocked('central_evidence_expired');
  return { mayRequestExecution: true, authority: 'central_go_contracts', reason: 'central_authorized', billingEnabled: false };
}

export type SolutionShoppingAttribution = {
  version: 1; sourceModule: 'go-espacios'; userId: string; organizationId: string | null;
  spaceId: string; incidentId: string; modelVersionId: string; solutionId: string; resourceIds: string[];
};
export type SolutionShoppingPreparation = {
  version: 1; kind: 'shopping_list_preparation'; scope: TaskScope; listId: string;
  command: Extract<ShoppingOperation, { type: 'command' }>; attribution: SolutionShoppingAttribution;
  execution: 'not_executed'; requiresCentralAuthorization: true; purchaseConfirmed: false;
};
const units: Record<string, ShoppingUnit> = { unidad: 'unidades', unidades: 'unidades', paquete: 'paquetes', paquetes: 'paquetes',
  docena: 'docenas', docenas: 'docenas', kg: 'kg', g: 'g', litro: 'litros', litros: 'litros', ml: 'ml' };

/** Pure handoff to runShoppingOperation; it neither runs that dispatcher nor purchases anything.
 * Keep the returned envelope/operation ID for retries. The caller must pass the real active-session
 * guard to the existing store, obtain its save receipt and retain attribution beside the incident.
 * Source identifiers stay INTERNAL in the envelope, never in the consumer's ordinary product notes. */
export function prepareSolutionShoppingCommand(input: {
  source: SolutionScope; solutionId: string; resources: readonly SolutionResource[];
  destination: { scope: TaskScope; organizationId: string | null; listId: string; revision: number };
  operationId: string; preparedOn: string;
}): SolutionShoppingPreparation {
  const { source, destination } = input;
  if (source.organizationId !== null) identifier(source.organizationId, 'la organización');
  for (const [value, label] of [[source.userId, 'la cuenta'], [source.spaceId, 'el espacio'], [source.incidentId, 'la incidencia'],
    [source.versionId, 'la versión espacial'], [input.solutionId, 'la solución'], [destination.listId, 'la lista'], [input.operationId, 'la operación']])
    identifier(value, label);
  if (destination.scope.userId !== source.userId || destination.organizationId !== source.organizationId
    || !/^live:(ADMIN|USER|BUSINESS)$/.test(destination.scope.context)
    || destination.scope.context === 'live:BUSINESS' && destination.organizationId === null)
    throw Error('La lista y la incidencia deben pertenecer a la misma cuenta y organización autorizadas.');
  if (!Number.isSafeInteger(destination.revision) || destination.revision < 0)
    throw Error('Revisa la versión de la lista antes de preparar los materiales.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.preparedOn) || !instant(input.preparedOn + 'T12:00:00Z')
    || new Date(input.preparedOn + 'T12:00:00Z').toISOString().slice(0, 10) !== input.preparedOn)
    throw Error('La fecha de preparación no es válida.');
  const materials = input.resources.filter(resource => resource.kind === 'material');
  if (!materials.length || materials.length > 60) throw Error('Selecciona entre uno y sesenta materiales para revisar en Compras.');
  const ids = new Set<string>(), names = new Set<string>();
  const changes: Extract<ShoppingOperation, { type: 'command' }>['changes'] = materials.map(resource => {
    identifier(resource.id, 'el material');
    if (ids.has(resource.id)) throw Error('Hay materiales repetidos. Revísalos antes de continuar.');
    ids.add(resource.id);
    if (typeof resource.name !== 'string' || !resource.name.trim() || typeof resource.requirements !== 'string')
      throw Error('Revisa el nombre y las características del material.');
    const name = shoppingName(resource.name);
    if (names.has(name)) throw Error('Hay materiales con el mismo nombre. Revisa sus presentaciones en Compras.');
    names.add(name);
    const unit = units[shoppingName(resource.unit)] ?? (SHOPPING_UNITS.includes(resource.unit as ShoppingUnit) ? resource.unit as ShoppingUnit : undefined);
    if (!unit) throw Error('Confirma la unidad del material en Compras; no se ha supuesto su presentación.');
    if (!isShoppingQuantity(resource.quantity)) throw Error('Confirma una cantidad entera por presentación; no se ha redondeado el material.');
    const stableId = `solution-material:${encodeURIComponent(input.operationId)}:${encodeURIComponent(resource.id)}`;
    return { type: 'saveItem', draft: { ...shoppingEditor(), id: stableId, observationId: stableId + ':observation',
      name: resource.name.trim(), category: 'other', quantity: String(resource.quantity), unit,
      notes: resource.requirements, usual: false, customCatalog: true, observedOn: input.preparedOn,
      price: '', store: '', brand: '', format: '', priceQuantity: '' } };
  });
  return { version: 1, kind: 'shopping_list_preparation', scope: { ...destination.scope }, listId: destination.listId,
    command: { type: 'command', revision: destination.revision, operationId: input.operationId, changes },
    attribution: { version: 1, sourceModule: 'go-espacios', userId: source.userId, organizationId: source.organizationId,
      spaceId: source.spaceId, incidentId: source.incidentId, modelVersionId: source.versionId, solutionId: input.solutionId,
      resourceIds: materials.map(resource => resource.id) },
    execution: 'not_executed', requiresCentralAuthorization: true, purchaseConfirmed: false };
}


import { createHash } from "node:crypto";
import {
  PickupError,
  validatePickupDraft,
  validatePickupConfig,
  pricePickupLines,
  assertPickupOpeningHours,
  assertPickupSlot,
  assertPickupId,
  applyPickupCommand,
  pickupCanRead,
  pickupCanManage,
  pickupOrderProjection,
  repeatPickupOrder,
  type PickupActor,
  type PickupBusiness,
  type PickupOrder,
  type PickupDraft,
  type PickupConfig,
  type PickupCommand,
  type PickupLine,
} from "@workspace/api-zod";

export type PickupUsual = {
  id: string;
  customerId: string;
  title: string;
  draft: PickupDraft;
};
/** Implemented by the common #932 adapter, under the ORIGINAL caller JWT and RLS.
 * transact MUST atomically lock business capacity + order revisions, store the idempotent result
 * and outbox, and reject reuse of an actor/key with a different fingerprint. No in-memory runtime fallback.
 */
export interface PickupTransaction {
  /** Canonical catalogue quote in this same transaction, including offers/extras. */
  quoteLines?(draft: PickupDraft, business: PickupBusiness): Promise<ReturnType<typeof pricePickupLines>>;
  businesses(): Promise<PickupBusiness[]>;
  business(id: string, branchId: string): Promise<PickupBusiness | null>;
  orders(): Promise<PickupOrder[]>;
  order(id: string): Promise<PickupOrder | null>;
  activeOrders(businessId: string, branchId: string): Promise<PickupOrder[]>;
  save(order: PickupOrder): Promise<void>;
  saveConfig(config: PickupConfig): Promise<void>;
  usuals(): Promise<PickupUsual[]>;
  saveUsual(value: PickupUsual): Promise<void>;
  /** One source ID, outbox deduplication by order ID/revision; existing Calendar/Listados/comms adapters consume it. */
  project(
    value: ReturnType<typeof pickupOrderProjection>,
    revision: number,
  ): Promise<void>;
}
export interface PickupRepository {
  ready?(authorization:string):Promise<boolean>;
  quote?(actor:PickupActor,businessId:string,line:PickupLine,startsAt?:string):Promise<Record<string,unknown>>;
  /** Must validate JWT and live membership, not user_metadata or client-provided business IDs. */
  actor(authorization: string): Promise<PickupActor>;
  read<T>(
    actor: PickupActor,
    work: (tx: PickupTransaction) => Promise<T>,
  ): Promise<T>;
  transact<T>(
    actor: PickupActor,
    requestId: string,
    fingerprint: string,
    work: (tx: PickupTransaction) => Promise<T>,
  ): Promise<T>;
}
export type PickupOperation =
  | {
      type: "create";
      requestId: string;
      orderId: string;
      draft: PickupDraft;
      confirmed: true;
    }
  | {
      type: "action";
      requestId: string;
      orderId: string;
      expectedRevision: number;
      command: PickupCommand;
    }
  | {
      type: "config";
      requestId: string;
      expectedRevision: number;
      config: PickupConfig;
    }
  | {
      type: "usual";
      requestId: string;
      id: string;
      title: string;
      orderId: string;
    };
const error = (code: string, message: string): never => {
  throw new PickupError(code, message);
};
const fingerprint = (value: unknown): string =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function createPickupService(
  repository: PickupRepository,
  clock = () => new Date().toISOString(),
) {
  const scoped = async (
    tx: PickupTransaction,
    businessId: string,
    branchId: string,
  ) => {
    const b = await tx.business(businessId, branchId);
    if (
      !b ||
      b.id !== businessId ||
      b.branchId !== branchId ||
      b.config.businessId !== businessId ||
      b.config.branchId !== branchId
    )
      error(
        "BUSINESS_UNAVAILABLE",
        "El comercio no está disponible para este encargo.",
      );
    assertPickupOpeningHours(b!.config, b!.openingHours);
    return b!;
  };
  return {
    async read(actor: PickupActor) {
      return repository.read(actor, async (tx) => ({
        businesses: await tx.businesses(),
        orders: (await tx.orders()).filter((o) => pickupCanRead(o, actor)),
        usuals: (await tx.usuals()).filter(
          (u) => u.customerId === actor.userId,
        ),
      }));
    },
    async execute(actor: PickupActor, operation: PickupOperation) {
      if (!operation || typeof operation !== "object")
        error("INVALID_COMMAND", "La acción no es válida.");
      assertPickupId(operation.requestId);
      assertPickupId(actor.userId);
      if (!["create", "action", "config", "usual"].includes(operation.type))
        error("INVALID_COMMAND", "La acción no es válida.");
      // Repository owns durable idempotency, business-wide serialization and compare-and-swap.
      return repository.transact(
        actor,
        operation.requestId,
        fingerprint(operation),
        async (tx) => {
          const now = clock();
          if (operation.type === "create") {
            if (operation.confirmed !== true)
              error(
                "CONFIRMATION_REQUIRED",
                "Confirma el encargo antes de enviarlo.",
              );
            assertPickupId(operation.orderId);
            validatePickupDraft(operation.draft);
            if (await tx.order(operation.orderId))
              error(
                "ORDER_EXISTS",
                "El encargo ya existe. Recupera su estado.",
              );
            const d = operation.draft,
              b = await scoped(tx, d.businessId, d.branchId);
            if(!tx.quoteLines&&d.lines.some(line=>line.selectedAssociationIds?.length||line.offerMembershipIds?.length))
              error('CATALOG_PICKUP_QUOTE_UNAVAILABLE','No se pudieron comprobar las variantes y complementos.');
            assertPickupSlot(
              b.config,
              d.window,
              now,
              await tx.activeOrders(b.id, b.branchId),
            );
            const lines = tx.quoteLines ? await tx.quoteLines(d,b) : pricePickupLines(d.lines, b.config, b.products);
            const order: PickupOrder = {
              version: 1,
              id: operation.orderId,
              customerId: actor.userId,
              businessId: d.businessId,
              branchId: d.branchId,
              currency: d.currency,
              maxBudgetMinor: d.maxBudgetMinor,
              notes: d.notes,
              window: { ...d.window },
              lines,
              status: "pending",
              revision: 1,
              payment: "at_pickup",
              proposal: null,
              totalMinor: null,
              approvedOverBudgetMinor: null,
              createdAt: now,
              updatedAt: now,
              history: [
                {
                  revision: 1,
                  actorId: actor.userId,
                  action: "create",
                  at: now,
                  message: "",
                },
              ],
            };
            await tx.save(order);
            await tx.project(pickupOrderProjection(order), order.revision);
            return order;
          }
          if (operation.type === "config") {
            const config = validatePickupConfig(operation.config);
            if (!pickupCanManage(actor, config.businessId, config.branchId))
              error("FORBIDDEN", "No puedes configurar este comercio.");
            const b = await scoped(tx, config.businessId, config.branchId);
            if (
              b.config.revision !== operation.expectedRevision ||
              config.revision !== operation.expectedRevision
            )
              error(
                "REVISION_CONFLICT",
                "Otro dispositivo ha cambiado la configuración. Recupera la última versión.",
              );
            assertPickupOpeningHours(config, b.openingHours);
            const next = { ...config, revision: config.revision + 1 };
            await tx.saveConfig(next);
            return next;
          }
          const order = await tx.order(operation.orderId);
          if (!order || !pickupCanRead(order, actor))
            error("FORBIDDEN", "No tienes acceso a este encargo.");
          const original = order!;
          if (operation.type === "usual") {
            if (original.customerId !== actor.userId)
              error(
                "FORBIDDEN",
                "Solo el cliente puede guardar su pedido habitual.",
              );
            assertPickupId(operation.id);
            if (
              typeof operation.title !== "string" ||
              !operation.title.trim() ||
              operation.title.length > 100
            )
              error(
                "INVALID_TITLE",
                "Indica un nombre para el pedido habitual.",
              );
            const value: PickupUsual = {
              id: operation.id,
              customerId: actor.userId,
              title: operation.title.trim(),
              draft: repeatPickupOrder(original),
            };
            await tx.saveUsual(value);
            return value;
          }
          if (
            !Number.isSafeInteger(operation.expectedRevision) ||
            operation.expectedRevision !== original.revision
          )
            error(
              "REVISION_CONFLICT",
              "El encargo ha cambiado. Revisa su última versión antes de continuar.",
            );
          const updated = applyPickupCommand(
            original,
            operation.command,
            actor,
            now,
          );
          if (
            operation.command.type === "propose" ||
            operation.command.type === "accept_proposal" ||
            (operation.command.type === "status" &&
              operation.command.status === "confirmed")
          ) {
            const b = await scoped(tx, original.businessId, original.branchId),
              terms = updated.proposal ?? updated;
            // Starting from already prepared orders, a price-only proposal must not fail the historic lead time.
            const changesWindow =
              terms.window.startsAt !== original.window.startsAt ||
              terms.window.endsAt !== original.window.endsAt;
            if (changesWindow || original.status === "pending")
              assertPickupSlot(
                b.config,
                terms.window,
                now,
                await tx.activeOrders(b.id, b.branchId),
                original.id,
              );
            if(tx.quoteLines)await tx.quoteLines({...original,lines:terms.lines,window:terms.window},b);
            else pricePickupLines(terms.lines, b.config, b.products);
          }
          await tx.save(updated);
          await tx.project(pickupOrderProjection(updated), updated.revision);
          return updated;
        },
      );
    },
  };
}

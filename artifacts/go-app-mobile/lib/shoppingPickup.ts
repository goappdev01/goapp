/** #936: local preparation only. Never submits, mutates a list, guesses an offer or sends shopping history. */
import type { ShoppingItem, ShoppingDocument } from "./shoppingNote";
import {
  assertPickupId,
  PICKUP_STATUS_LABELS,
  pickupDecimal,
  validatePickupDraft,
  type PickupBusiness,
  type PickupDraft,
  type PickupLine,
  type PickupOrder,
  type PickupWindow,
} from "@workspace/api-zod";
export type ShoppingPickupSource = {
  userId: string;
  listId: string;
  items: readonly ShoppingItem[];
};
export type ShoppingPickupReference = {
  establishmentId?: string;
  branchId?: string;
  commercialProductId?: string;
  confidence?: "declared" | "verified" | "pending";
};
export type ShoppingPickupIssue = {
  itemId: string;
  code: "MEASUREMENT_REVIEW" | "PRODUCT_CHANGED" | "CATALOG_REQUIRED";
  message: string;
};
export type ShoppingPickupPrepared = {
  version: 1;
  draft: PickupDraft | null;
  issues: ShoppingPickupIssue[];
  /** Private link remains client-side. It is not part of the merchant's request. */
  origin: {
    userId: string;
    sourceListId: string;
    sourceItemIds: string[];
    itemRevisions: { id: string; revision: number }[];
  };
};
export type ShoppingPickupOptions = {
  selectedItemIds: readonly string[];
  newLineId: () => string;
  references?: Readonly<Record<string, ShoppingPickupReference>>;
  /** Required review for units not directly representable; never guess package size or round a weight. */
  reviewedMeasurements?: Readonly<
    Record<
      string,
      { quantity: string; unit: PickupLine["unit"]; approximate: boolean }
    >
  >;
  sharePreparationNotes?: boolean;
  maxBudgetMinor?: number | null;
};
const simpleUnits: Partial<Record<ShoppingItem["unit"], PickupLine["unit"]>> = {
  unidades: "unit",
  kg: "kg",
  g: "g",
  litros: "litre",
};
export function prepareShoppingPickup(
  source: ShoppingPickupSource,
  business: PickupBusiness,
  options: ShoppingPickupOptions,
): ShoppingPickupPrepared {
  assertPickupId(source.userId);
  if (
    typeof source.listId !== "string" ||
    !source.listId.trim() ||
    source.listId.length > 1024
  )
    throw Error("La lista de origen no es válida.");
  if (
    !business.config.enabled ||
    business.id !== business.config.businessId ||
    business.branchId !== business.config.branchId
  )
    throw Error(
      "Selecciona un comercio y una sucursal con recogida habilitada.",
    );
  const ids = new Set(options.selectedItemIds);
  if (
    !ids.size ||
    ids.size !== options.selectedItemIds.length ||
    ids.size > 100
  )
    throw Error("Selecciona entre uno y cien productos, sin repetirlos.");
  if ([...ids].some((id) => !source.items.some((item) => item.id === id)))
    throw Error("La selección ha cambiado. Revisa los productos de la lista.");
  const items = source.items
    .filter((item) => ids.has(item.id))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => a.item.order - b.item.order || a.index - b.index)
    .map((row) => row.item);
  const issues: ShoppingPickupIssue[] = [],
    lines: PickupLine[] = [];
  const usedIds = new Set<string>();
  for (const item of items) {
    const reviewed = options.reviewedMeasurements?.[item.id],
      unit = reviewed?.unit ?? simpleUnits[item.unit];
    let quantity = reviewed?.quantity ?? String(item.quantity);
    try {
      if (!unit) throw Error("Unit needs review");
      pickupDecimal(quantity);
      if (unit === "unit" && pickupDecimal(quantity) % 1000)
        throw Error("Whole units required");
    } catch {
      issues.push({
        itemId: item.id,
        code: "MEASUREMENT_REVIEW",
        message:
          "Revisa cantidad y unidad de " +
          item.name +
          ". No se ha convertido ni redondeado.",
      });
      continue;
    }
    const ref = options.references?.[item.id];
    let productId: string | undefined;
    if (
      ref?.confidence === "verified" &&
      ref.establishmentId === business.id &&
      ref.branchId === business.branchId &&
      ref.commercialProductId
    ) {
      const product = business.products.find(
        (p) =>
          p.id === ref.commercialProductId &&
          p.active &&
          p.businessId === business.id &&
          p.unit === unit,
      );
      if (!product) {
        issues.push({
          itemId: item.id,
          code: "PRODUCT_CHANGED",
          message:
            "La oferta de " +
            item.name +
            " ha cambiado. Elige otra o confirma texto libre.",
        });
        continue;
      }
      productId = product.id;
    }
    if (!productId && !business.config.freeText) {
      issues.push({
        itemId: item.id,
        code: "CATALOG_REQUIRED",
        message:
          "Selecciona una oferta de este comercio para " + item.name + ".",
      });
      continue;
    }
    const lineId = options.newLineId();
    assertPickupId(lineId);
    if (usedIds.has(lineId))
      throw Error(
        "No se pudo asignar una referencia independiente al producto.",
      );
    usedIds.add(lineId);
    lines.push({
      id: lineId,
      ...(productId ? { productId } : {}),
      title: item.name,
      quantity,
      unit: unit!,
      approximate: reviewed?.approximate ?? false,
      preparation: options.sharePreparationNotes === true ? item.notes : "",
    });
  }
  return {
    version: 1,
    issues,
    draft: issues.length
      ? null
      : {
          version: 1,
          businessId: business.id,
          branchId: business.branchId,
          lines,
          window: { startsAt: "", endsAt: "" },
          notes: "",
          currency: "EUR",
          maxBudgetMinor: options.maxBudgetMinor ?? null,
        },
    origin: {
      userId: source.userId,
      sourceListId: source.listId,
      sourceItemIds: items.map((item) => item.id),
      itemRevisions: items.map((item) => ({
        id: item.id,
        revision: item.revision,
      })),
    },
  };
}
/** Local review must still obtain a new pickup window and explicit confirmation. No transport here. */
export function shoppingPickupSubmission(
  prepared: ShoppingPickupPrepared,
  current: ShoppingPickupSource,
  window: PickupWindow,
  authorization: {
    confirmed: true;
    businessId: string;
    branchId: string;
    requestId: string;
    orderId: string;
  },
  reviewedDraft?: PickupDraft,
) {
  if (
    authorization.confirmed !== true ||
    !prepared.draft ||
    prepared.issues.length
  )
    throw Error("Revisa y confirma el encargo antes de enviarlo.");
  if (
    current.userId !== prepared.origin.userId ||
    current.listId !== prepared.origin.sourceListId
  )
    throw Error("La cuenta o lista ha cambiado. No se ha enviado nada.");
  for (const snapshot of prepared.origin.itemRevisions) {
    const item = current.items.find((item) => item.id === snapshot.id);
    if (!item || item.revision !== snapshot.revision)
      throw Error(
        "Un producto ha cambiado desde la revisión. Revisa el encargo de nuevo.",
      );
  }
  if (
    authorization.businessId !== prepared.draft.businessId ||
    authorization.branchId !== prepared.draft.branchId
  )
    throw Error(
      "El comercio o la sucursal ha cambiado. Confirma el destino correcto.",
    );
  assertPickupId(authorization.requestId);
  assertPickupId(authorization.orderId);
  const reviewed = reviewedDraft ?? prepared.draft;
  if (
    reviewed.businessId !== prepared.draft.businessId ||
    reviewed.branchId !== prepared.draft.branchId
  )
    throw Error("El destino de la revisión ha cambiado.");
  const draft = validatePickupDraft({
    ...reviewed,
    lines: reviewed.lines.map((line) => ({ ...line })),
    window: { ...window },
  });
  // The private list ID, owner, favourites, budget history and prices cannot reach this request.
  return {
    type: "create" as const,
    requestId: authorization.requestId,
    orderId: authorization.orderId,
    draft,
    confirmed: true as const,
  };
}
export function shoppingPickupReceiptLink(
  prepared: ShoppingPickupPrepared,
  receipt: PickupOrder,
  expectedOrderId: string,
) {
  if (
    !prepared.draft ||
    receipt.id !== expectedOrderId ||
    !(receipt.status in PICKUP_STATUS_LABELS) ||
    receipt.payment !== "at_pickup" ||
    receipt.version !== 1 ||
    receipt.customerId !== prepared.origin.userId ||
    receipt.businessId !== prepared.draft.businessId ||
    receipt.branchId !== prepared.draft.branchId ||
    !Number.isSafeInteger(receipt.revision) ||
    receipt.revision < 1
  )
    throw Error(
      "No se pudo vincular la respuesta a este encargo. Conserva el borrador.",
    );
  assertPickupId(receipt.id);
  validatePickupDraft(receipt);
  return {
    sourceListId: prepared.origin.sourceListId,
    sourceItemIds: [...prepared.origin.sourceItemIds],
    establishmentId: receipt.businessId,
    branchId: receipt.branchId,
    orderId: receipt.id,
    authorization: "explicit_confirmation_required" as const,
    priceBasis: "merchant_confirmation_required" as const,
  };
}

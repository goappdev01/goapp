/** Owner-authorized DEV rehearsal. No transport, order creation, receipt, stock or calendar effects. */
import type { PickupBusiness } from "@workspace/api-zod";
import type { ShoppingItem } from "@/lib/shoppingNote";
import type { PickupSnapshot } from "./pickup";
export function pickupPreviewSnapshot(): PickupSnapshot {
  const business = (
    id: string,
    name: string,
    categories: string[],
  ): PickupBusiness => ({
    id,
    branchId: id + "-branch",
    name,
    location: "Establecimiento ficticio · solo prueba",
    products: [],
    config: {
      version: 1,
      businessId: id,
      branchId: id + "-branch",
      revision: 0,
      enabled: true,
      categories,
      timezone: "Europe/Madrid",
      freeText: true,
      minimumLeadMinutes: 0,
      windows: Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        from: "08:00",
        to: "22:00",
        capacity: 20,
      })),
    },
    openingHours: Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      from: "08:00",
      to: "22:00",
    })),
  });
  return {
    businesses: [
      business("preview-food-shop", "PRUEBA · Comercio de alimentación", [
        "alimentacion",
        "fruteria",
        "panaderia",
        "supermercado",
      ]),
      business("preview-market", "PRUEBA · Mercado", [
        "mercado",
        "carniceria",
        "pescaderia",
        "alimentacion",
      ]),
    ],
    orders: [],
    usuals: [],
  };
}
export function pickupPreviewItems(): ShoppingItem[] {
  return [
    {
      name: "Manzanas de prueba",
      category: "produce",
      quantity: 1,
      unit: "kg",
    },
    {
      name: "Pan de prueba",
      category: "bakery",
      quantity: 2,
      unit: "unidades",
    },
    {
      name: "Producto a granel de prueba",
      category: "pantry",
      quantity: 0.5,
      unit: "kg",
    },
  ].map(
    (item, index) =>
      ({
        id: "preview-item-" + index,
        revision: 1,
        bought: false,
        usual: false,
        selected: true,
        order: index,
        notes: "",
        prices: [],
        ...item,
      }) as ShoppingItem,
  );
}

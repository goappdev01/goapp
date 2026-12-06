import { ADMIN_BUSINESS_MODULES } from "@workspace/api-zod";
import {
  loadCommercialDemo,
  updateCommercialDemo,
} from "../components/espacios/commercialDemoStore";
import { createModuleEconomics } from "./moduleEconomics";
/** Uses the existing per-identity commercial JSON in DEV. No remote price authority is claimed. */
export function localModuleEconomics(
  userId: string,
  canRead: () => boolean,
  canManage: () => boolean,
) {
  const access = { localOnly: true, canUse: canRead };
  return createModuleEconomics({
    userId,
    canRead,
    canManage,
    moduleKeys: () => ADMIN_BUSINESS_MODULES.map((m) => m.key),
    load: () => loadCommercialDemo(userId, access),
    update: (change) =>
      updateCommercialDemo(userId, change, {
        localOnly: true,
        canUse: () => canRead() && canManage(),
      }),
  });
}

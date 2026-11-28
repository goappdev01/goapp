import { z } from "zod";
import { adminModuleKeySchema, adminModuleProgressRecordSchema, adminModuleProgressWriteSchema, type AdminModuleProgressWrite } from "@workspace/api-zod";
import { supabaseApiRequest } from "./booking";
import { captureAuthIdentity, isAuthIdentityCurrent } from "@/lib/authSession";

export type AdminModuleHistoryRow = { id: number; module_key: string; revision: number; actor_user_id: string; request_id: string; previous_value: unknown; new_value: unknown; created_at: string };
export async function adminModuleProgressRequest(userId: string, key?: string, write?: AdminModuleProgressWrite, history = false) {
  const identity = await captureAuthIdentity();
  if (!identity || identity.userId !== userId) throw Error("La sesión ha cambiado. Vuelve a entrar en Administración.");
  if (key) adminModuleKeySchema.parse(key);
  const path = "/supabase/admin/module-progress" + (key ? "/" + encodeURIComponent(key) + (history ? "/history" : "") : "");
  if (write) adminModuleProgressWriteSchema.parse(write);
  const result = await supabaseApiRequest<unknown>(path, write ? { method: "PUT", body: JSON.stringify(write) } : {}, true, userId);
  if (!await isAuthIdentityCurrent(identity)) throw Error("La sesión ha cambiado. No se muestra información de otra cuenta.");
  if (write) return { record: z.object({ record: adminModuleProgressRecordSchema }).parse(result).record };
  if (history) return z.object({ history: z.array(z.object({ id: z.number(), module_key: z.string(), revision: z.number(), actor_user_id: z.string(), request_id: z.string(), previous_value: z.record(z.unknown()), new_value: z.record(z.unknown()), created_at: z.string() })) }).parse(result);
  return z.object({ records: adminModuleProgressRecordSchema.array() }).parse(result);
}

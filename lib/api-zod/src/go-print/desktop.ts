import { z } from "zod";
import { printIdSchema } from "./contracts";

export const desktopSecretSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const demoKindSchema = z.enum(["shop_qr", "test_page", "fixture_pdf"]);
export const demoJobStateSchema = z.enum(["pending", "enqueued", "processing", "completed", "error", "uncertain"]);
export const desktopBootstrapSchema = z.object({
  version: z.literal(1), origin: z.string().url().max(400), business: printIdSchema,
  enrollment: printIdSchema, ticket: desktopSecretSchema, expires_at: z.string().datetime(),
  shop_slug:z.string().regex(/^[a-z0-9-]{1,80}$/),
}).strict();
export const desktopRedeemSchema = z.object({
  business: printIdSchema, enrollment: printIdSchema, ticket: desktopSecretSchema,
  device: printIdSchema, token_hash: z.string().regex(/^[a-f0-9]{64}$/),
  name: z.string().trim().min(1).max(160),
}).strict();
const queue = z.string().min(1).max(240).refine(v=>!/[\u0000-\u001f\u007f]/.test(v));
export const desktopSettingsSchema = z.object({
  version: z.number().int().nonnegative(), demo_enabled: z.boolean(),
  queues: z.array(queue).max(100),
}).strict().refine(v=>new Set(v.queues).size===v.queues.length,"Duplicate queue");
export const demoPrintCommandSchema = z.object({
  agent_id: printIdSchema, queue, kind: demoKindSchema, request_key: printIdSchema,
  consent: z.literal(true),
}).strict();
export const demoManifestSchema = z.object({
  version: z.literal(1), id: printIdSchema, business: printIdSchema, agent: printIdSchema,
  queue, kind: demoKindSchema, asset_sha256: z.string().regex(/^[a-f0-9]{64}$/),
  // Only a canonical, public shop link. Never an uploaded file or an order token.
  shop_url: z.string().url().max(600).nullable(),
  expires_at: z.string().datetime(), copies: z.literal(1),
}).strict();
export const demoReportSchema = z.object({
  id: printIdSchema, state: demoJobStateSchema.exclude(["pending"]),
  spool_id: z.string().regex(/^[1-9][0-9]{0,9}$/).nullable(),
  code: z.string().regex(/^[A-Z_]{1,100}$/).nullable(),
}).strict().refine(v=>!["enqueued","processing","completed"].includes(v.state)||v.spool_id!==null,"Queue receipt required");
export type DemoManifest = z.infer<typeof demoManifestSchema>;
export function isVirtualPrintDevice(device:{queue?:string;model?:string;connection?:string}){
 return /PORTPROMPT|FILE:|XPSPort|AnyDesk|TeamViewer|Microsoft Print to PDF|Microsoft XPS Document|OneNote|(^|\s)Fax($|\s)/i.test([device.queue,device.model,device.connection].join(" "));
}

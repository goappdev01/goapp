import { z } from "zod";
import { printIdSchema } from "./contracts";

const slug = z.string().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).refine(s => s !== "cuenta");
export const printQrReferenceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("shop"), slug }).strict(),
  z.object({ kind: z.literal("order"), slug, business: printIdSchema, order: printIdSchema,
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional() }).strict(),
]);
export const printQrResolveSchema = z.object({ reference: printQrReferenceSchema, audience: z.enum(["client","staff"]) }).strict();
export type PrintQrReference = z.infer<typeof printQrReferenceSchema>;

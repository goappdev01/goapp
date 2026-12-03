import { z } from "zod";
import { printIdSchema } from "./contracts";

export const printAccountLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
}).strict();
export const printAccountRegistrationSchema = printAccountLoginSchema.extend({
  password: z.string().min(12).max(128),
  full_name: z.string().trim().min(1).max(200),
  kind: z.enum(["customer", "professional"]),
});
export const printEnrollmentSchema = z.object({
  legal_name: z.string().trim().min(2).max(200),
  tax_id: z.string().trim().min(3).max(32),
  trading_name: z.string().trim().max(200).default(""),
  address: z.string().trim().min(1).max(4000),
}).strict();
export const printShopEnrollmentSchema = z.object({
  business_id: printIdSchema,
  slug: z.string().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
}).strict();

import { z } from "zod";
import {paperRectSchema} from './print-layout';

const label = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .refine((v) => !/[\u0000-\u001f\u007f]/.test(v));
const mm = z.number().positive().max(5000);
export const orientationSchema = z.enum(["portrait", "landscape"]);
export const bindingSchema = z.enum(["long_edge", "short_edge"]);
export const formatMappingSchema = z
  .object({
    name: label.refine((v) => v.length <= 40),
    driver_id: label,
    width_mm: mm,
    height_mm: mm,
  })
  .strict();
export const mediaMappingSchema = z
  .object({
    paper_type: label.refine((v) => v.length <= 100),
    driver_id: label,
  })
  .strict();
export const traySchema = z
  .object({
    id: label,
    name: label,
    driver_id: label.nullable(),
    enabled: z.boolean(),
    paper_size: label.refine((v) => v.length <= 40),
    paper_type: label.refine((v) => v.length <= 100),
    grammage: z.number().int().min(1).max(2000).nullable(),
    finish: z.string().trim().max(80),
    // An operator's stock declaration is never a physical sensor reading.
    operator_confirmed: z.boolean(),
  })
  .strict();
export const deviceSchema = z
  .object({
    queue: label,
    name: label,
    model: z.string().max(240),
    connection: z.string().max(240),
    connection_kind: z.enum(["usb", "network", "other", "unknown"]),
    status: z.string().max(240),
    online: z.boolean().nullable(),
    formats: z
      .array(
        z
          .object({
            driver_id: label,
            width_mm: mm.nullable(),
            height_mm: mm.nullable(),
            imageable:z.object({portrait:paperRectSchema.nullable(),landscape:paperRectSchema.nullable()}).strict().optional(),
          })
          .strict(),
      )
      .max(500),
    colors: z.array(label).max(20),
    sides: z.array(label).max(20),
    orientations: z.array(label).max(20),
    media: z.array(label).max(200),
    bins: z.array(z.object({ id: label, name: label }).strict()).max(200),
    max_copies: z.number().int().positive().nullable(),
    error: z
      .string()
      .regex(/^[A-Z_]+$/)
      .nullable(),
  })
  .strict();
export const inventorySchema = z
  .object({ devices: z.array(deviceSchema).max(100) })
  .strict()
  .refine(
    (v) => new Set(v.devices.map((d) => d.queue)).size === v.devices.length,
    "Duplicate queue",
  );
export type DetectedPrintDevice = z.infer<typeof deviceSchema>;
export type PrintTray = z.infer<typeof traySchema>;

/** Comparison of capability sets is only a prefilter. The driver must validate each ticket. */
export function deviceSupportsProfile(
  device: DetectedPrintDevice,
  profile: {
    paper_size: string;
    paper_type: string;
    color_mode: string;
    sides: string;
    grammage: number | null;
    orientation?: string;
    duplex_binding?: string;
  },
  printer: {
    formats?: z.infer<typeof formatMappingSchema>[];
    media_mappings?: z.infer<typeof mediaMappingSchema>[];
  },
) {
  const format = printer.formats?.find((f) => f.name === profile.paper_size);
  const media = printer.media_mappings?.find(
    (m) => m.paper_type === profile.paper_type,
  );
  if (device.error || device.online===false || !format || !media) return false;
  return (
    device.formats.some(
      (f) =>
        f.driver_id === format.driver_id &&
        f.width_mm !== null &&
        f.height_mm !== null &&
        Math.abs(f.width_mm - format.width_mm) < 0.1 &&
        Math.abs(f.height_mm - format.height_mm) < 0.1,
    ) &&
    device.media.includes(media.driver_id) &&
    device.colors.includes(
      profile.color_mode === "color" ? "Color" : "Monochrome",
    ) &&
    device.orientations.includes(
      profile.orientation === "landscape" ? "Landscape" : "Portrait",
    ) &&
    device.sides.includes(
      profile.sides === "single"
        ? "OneSided"
        : profile.duplex_binding === "short_edge"
          ? "TwoSidedShortEdge"
          : "TwoSidedLongEdge",
    )
  );
}

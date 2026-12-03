import { z } from "zod";
import { PRINT_LIMITS, printIdSchema } from "./contracts";

export const DOCUMENT_SECURITY = Object.freeze({
  maxPages: 100, maxPagePixels: 40_000_000, maxTotalPixels: 200_000_000,
  maxDimensionPt: 3600, maxArtifactBytes: PRINT_LIMITS.fileBytes,
  maxPreviewBytes: 2 * 1024 * 1024, maxDerivedBytes: 50 * 1024 * 1024,
  scanTimeoutMs: 30_000, conversionTimeoutMs: 120_000,
  leaseSeconds: 300, maxAttempts: 3, signatureMaxAgeHours: 72,
});
export const documentSecurityStateSchema = z.enum([
  "queued", "scanning", "converting", "validated", "rejected", "blocked",
  "analysis_error", "conversion_error", "expired",
]);
export type DocumentSecurityState = z.infer<typeof documentSecurityStateSchema>;
const transitions: Record<DocumentSecurityState, readonly DocumentSecurityState[]> = {
  queued: ["scanning", "expired", "blocked"],
  scanning: ["converting", "rejected", "blocked", "analysis_error", "expired"],
  converting: ["validated", "rejected", "blocked", "conversion_error", "expired"],
  validated: ["blocked", "expired"], rejected: ["expired"], blocked: ["scanning", "expired"],
  analysis_error: ["scanning", "expired"], conversion_error: ["scanning", "expired"], expired: [],
};
export function canTransitionDocumentSecurity(before: DocumentSecurityState, after: DocumentSecurityState) {
  return transitions[before].includes(after);
}
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const normalizedPrintArtifactSchema = z.object({
  id: printIdSchema, format: z.literal("raster_pdf_v1"), source_sha256: hash,
}).strict();
export const securityScanReportSchema = z.object({
  sha256: hash,
  engine: z.literal("ClamAV"), version: z.string().regex(/^[0-9][0-9A-Za-z.+_-]{0,79}$/),
  database_version: z.string().regex(/^[0-9]{1,15}$/),
  signatures_at: z.string().datetime({offset: true}), scanned_at: z.string().datetime({offset: true}),
  verdict: z.literal("clean"),
}).strict();
export const normalizedPageSchema = z.object({
  number: z.number().int().min(1).max(DOCUMENT_SECURITY.maxPages),
  width_pt: z.number().min(1).max(DOCUMENT_SECURITY.maxDimensionPt),
  height_pt: z.number().min(1).max(DOCUMENT_SECURITY.maxDimensionPt),
  size_basis:z.enum(['document_points','image_dpi','assumed_300dpi']).optional(),
  width_px: z.number().int().positive().max(25000), height_px: z.number().int().positive().max(25000),
}).strict().refine(p => p.width_px * p.height_px <= DOCUMENT_SECURITY.maxPagePixels);
export const normalizedDocumentMetadataSchema = z.object({
  format: z.literal("raster_pdf_v1"), source_sha256: hash,
  converter: z.string().regex(/^[a-zA-Z0-9_.:+@-]{1,180}$/),
  pages: z.array(normalizedPageSchema).min(1).max(DOCUMENT_SECURITY.maxPages),
}).strict().superRefine((m,ctx)=>{
  if(m.pages.some((p,i)=>p.number!==i+1) || m.pages.reduce((n,p)=>n+p.width_px*p.height_px,0)>DOCUMENT_SECURITY.maxTotalPixels)
    ctx.addIssue({code:"custom",message:"Invalid page sequence or total pixel limit"});
});
export type SecurityScanReport = z.infer<typeof securityScanReportSchema>;
export type NormalizedDocumentMetadata = z.infer<typeof normalizedDocumentMetadataSchema>;

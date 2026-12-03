import {z} from "zod";
import {printIdSchema} from "./contracts";
import {immediateDraftSchema,immediateSelectionSchema} from "./operations";
const hash=z.string().regex(/^[a-f0-9]{64}$/);
export const acceptDocumentConfigurationSchema=z.object({configuration_hash:hash}).strict();
export const acceptDocumentVisualSchema=z.object({configuration_hash:hash,document_revision:hash,artifact_revision:printIdSchema,receipts:z.array(z.string().regex(/^[A-Za-z0-9_-]{43}$/)).min(1).max(100)}).strict();
export const acceptDocumentSetSchema=z.object({set_hash:hash}).strict();
export const reviseImmediateDocumentsSchema=z.object({
 expected_version:z.number().int().positive(),
 documents:z.array(z.union([
  immediateSelectionSchema.shape.lines.element,
  immediateDraftSchema.shape.documents.element.extend({client_key:z.string().regex(/^[1-9][0-9]{0,8}$/)}).strict(),
 ])).min(1).max(5),items:immediateDraftSchema.shape.items,
}).strict();
export type DocumentReview={
 document_id:string;name:string;configuration_hash:string;document_revision:string|null;configuration_revision:number;
 configuration:Record<string,unknown>;configuration_accepted:boolean;configuration_accepted_at:string|null;
 visual_accepted:boolean;visual_accepted_at:string|null;actor_kind:string|null;
 preview:{ready:boolean;state:string;page_count:number;artifact_revision:string|null};
};
export type OrderReview={required:boolean;can_accept:boolean;documents:DocumentReview[];set_hash:string;all_configured:boolean;all_visuals_accepted:boolean;set_accepted:boolean;set_accepted_at:string|null;print_result?:import('./print-layout').PrintResultReview;history?:{document_id:string;kind:string;accepted_at:string;configuration_revision:number;current:boolean;actor_kind:string}[]};

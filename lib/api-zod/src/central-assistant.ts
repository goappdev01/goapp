import {z} from "zod";

export const centralMessageSchema=z.object({role:z.enum(["user","assistant"]),text:z.string().trim().min(1).max(4000)}).strict();
const localTime=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
/** Conversation references are hints, never authorization or a cached availability promise. */
export const centralBookingContextSchema=z.object({
  intent:z.enum(["consult","reserve"]).default("consult"),
  requested:z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),timeFrom:localTime.nullable(),timeTo:localTime.nullable()}).strict(),
  business:z.object({id:z.string().uuid(),name:z.string().min(1).max(240),activity:z.string().max(80),timezone:z.string().max(100)}).strict().optional(),
  services:z.array(z.object({id:z.string().uuid(),name:z.string().max(240),durationMinutes:z.number().int().positive(),price:z.number().nonnegative().nullable(),currency:z.string().length(3)}).strict()).max(6).default([]),
  alternatives:z.array(z.object({startsAt:z.string().datetime({offset:true}),endsAt:z.string().datetime({offset:true}),staffId:z.string().uuid().nullable()}).strict()).max(3).default([]),
  options:z.array(z.object({id:z.string().uuid(),name:z.string().max(240),price:z.number().nonnegative().nullable(),currency:z.string().length(3)}).strict()).max(32).default([]),
  selection:z.object({business_id:z.string().uuid(),service_ids:z.array(z.string().uuid()).min(1).max(8),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    selected_ids:z.array(z.string().uuid()).max(32).default([]),staff_id:z.string().uuid().nullable(),party_size:z.number().int().min(1).max(40).nullable(),time_from:localTime.nullable(),time_to:localTime.nullable()}).strict().optional(),
}).strict();
export type CentralBookingContext=z.infer<typeof centralBookingContextSchema>;
export const centralConversationSchema=z.object({consent:z.literal(true),requestId:z.string().uuid().optional(),timeZone:z.string().min(1).max(100).optional(),
  spaceIncidentId:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/).optional(),
  spaceWorkspace:z.literal(true).optional(),
  boardId:z.string().uuid().optional(),boardContextConsent:z.literal(true).optional(),bookingContextVersion:z.literal(1).optional(),bookingContext:centralBookingContextSchema.optional(),messages:z.array(centralMessageSchema).min(1).max(20)})
  .strict().refine(body=>body.messages.at(-1)?.role==="user"&&body.messages.reduce((n,m)=>n+m.text.length,0)<=12000,"Contexto demasiado extenso")
  .refine(body=>!body.boardId||body.boardContextConsent===true&&!body.spaceIncidentId,"Autoriza un único contexto explícito")
  .refine(body=>!body.bookingContext||!body.boardId&&!body.spaceIncidentId&&!body.spaceWorkspace,"No mezcles datos de reservas con otro contexto");
/** A separate, explicit choice is required before storing conversation text across devices. */
export const centralHistoryWriteSchema=z.object({consent:z.literal(true),revision:z.number().int().min(0),
  messages:z.array(centralMessageSchema).max(20)}).strict()
  .refine(body=>body.messages.reduce((n,m)=>n+m.text.length,0)<=12000,"Historial demasiado extenso");
export type CentralMessage=z.infer<typeof centralMessageSchema>;
export const centralProposalSchema=z.object({id:z.string().uuid(),state:z.enum(["prepared","submitting"]).default("prepared"),summary:z.object({
  business:z.string().min(1).max(240),services:z.array(z.string().min(1).max(240)).min(1).max(32),
  startsAt:z.string().datetime({offset:true}),endsAt:z.string().datetime({offset:true}),
  total:z.number().finite().nonnegative(),currency:z.string().length(3),timezone:z.string().min(1).max(100),
  professional:z.string().min(1).max(240).optional(),partySize:z.number().int().min(1).max(40).optional(),
  conditions:z.array(z.string().min(1).max(400)).max(8).optional(),
}).strict()}).strict();
export type CentralProposal=z.infer<typeof centralProposalSchema>;
/** Model-visible operations cannot execute a booking. Execution stays in GO's explicit confirmation route. */
export type CentralToolRegistration={module:string;name:string;requiresConfirmation:boolean;enabled:boolean};
export const CENTRAL_AI_TOOLS:readonly CentralToolRegistration[]=Object.freeze([
  {module:"bookings",name:"read_catalog",requiresConfirmation:false,enabled:true},
  {module:"bookings",name:"read_services",requiresConfirmation:false,enabled:true},
  {module:"bookings",name:"read_availability",requiresConfirmation:false,enabled:true},
  {module:"bookings",name:"prepare_booking",requiresConfirmation:true,enabled:true},
  {module:"spaces",name:"read_space_context",requiresConfirmation:false,enabled:true},
  {module:"boards",name:"read_boards",requiresConfirmation:false,enabled:true},
  {module:"boards",name:"prepare_board_change",requiresConfirmation:true,enabled:true},
]);

import {requireBookingGapPolicy} from "../lib/bookingGapPolicy";
import { createHash } from "node:crypto";
import { Router, type IRouter, type Request, type RequestHandler, type Response } from "express";
import { requireAdmin, requireAdminPermission } from "../middleware/requireAdmin";
import { bearerHeader, supabaseRequest } from "../lib/supabase";

const router: IRouter = Router();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const authorizeCommunication: RequestHandler = (req, res, next) => {
  const mode = req.header("x-go-ai-communication");
  if (mode === undefined) return next();
  if (mode !== "1") { res.status(400).json({ error: "Contexto de GO IA inválido." }); return; }
  return requireAdmin(req, res, () => requireAdminPermission("admin.access")(req, res, next));
};

async function requireOwnCommunicationBooking(req: Request, res: Response, id: string): Promise<boolean> {
  const owner: string | undefined = res.locals?.adminUserId;
  if (!owner) return true; // Existing participant authorization covers the ordinary manual flow.
  const query = new URLSearchParams({ select: "id", id: "eq." + id, customer_id: "eq." + owner, limit: "1" });
  const reply = await supabaseRequest("/rest/v1/bookings?" + query, { headers: bearerHeader(req.header("authorization")) });
  if (!reply.ok) throw Error("No se pudo verificar el acceso a la reserva.");
  const match = await reply.json() as { id: string }[];
  if (Array.isArray(match) && match.length === 1 && match[0].id === id) return true;
  res.status(403).json({ error: "Esta reserva no pertenece a la bandeja personal." });
  return false;
}

const operations = new Set(["propose", "counter", "accept", "reject", "cancel", "confirm"]);
const fields = new Set(["operation", "requestId", "expectedRevision", "proposalId", "dateISO", "date", "time", "startsAt", "acceptFinancialTerms", "selection"]);
type RpcError = { code?: string; message?: string };
const messages: Record<string, string> = {
  BOOKING_CONFLICT: "El horario ya no está disponible. La reserva original se conserva.",
  BOOKING_RESOURCE_CONFLICT: "El recurso necesario ya está ocupado. Elige otra franja; la reserva original se conserva.",
  BOOKING_RESOURCE_UNAVAILABLE: "El recurso necesario no está disponible en esa franja. Elige otra; la reserva original se conserva.",
  RESTAURANT_CAPACITY_UNAVAILABLE: "No hay mesa o aforo suficiente en esa franja. Elige otra; la reserva original se conserva.",
  BOOKING_REVISION_CONFLICT: "La reserva ha cambiado. Actualiza antes de decidir.",
  BOOKING_PROPOSAL_CHANGED: "La propuesta ha cambiado. Actualiza antes de decidir.",
  BOOKING_REQUEST_REUSED: "Este identificador ya corresponde a otra operación.",
  BOOKING_NOT_ACTIVE: "La reserva ya no admite esta operación.",
  BOOKING_ORIGINAL_CHANGED: "El horario original ha cambiado. Actualiza la reserva.",
  BOOKING_OTHER_PARTICIPANT_REQUIRED: "La decisión corresponde al otro participante.",
  BOOKING_DISCOUNT_RESCHEDULE_REVIEW_REQUIRED: "Ese horario requiere revisar el importe con la empresa. La reserva conserva su horario y precio actuales.",
  BOOKING_FINANCIAL_ACCEPTANCE_REQUIRED: "Confirma expresamente las condiciones existentes. No se realizan cobros ni devoluciones.",
  BOOKING_OUTSIDE_AVAILABILITY: "El intervalo completo queda fuera de la disponibilidad.",
  BOOKING_BUSINESS_UNAVAILABLE: "El establecimiento no está disponible para este cambio.",
  BOOKING_STAFF_UNAVAILABLE: "El profesional no está disponible para los servicios de esta reserva.",
  BOOKING_SERVICE_UNAVAILABLE: "Un servicio de la reserva no está disponible.",
  BOOKING_INVALID_INTERVAL: "Selecciona un horario futuro con la duración original.",
  BOOKING_NONEXISTENT_LOCAL_TIME: "Esa hora no existe por el cambio de horario. Selecciona otra.",
  BOOKING_AMBIGUOUS_LOCAL_TIME: "Esa hora se repite por el cambio de horario. Selecciona una hora inequívoca.",
  BOOKING_CATALOG_CHANGED: "El catálogo o sus precios han cambiado. Revisa la propuesta antes de enviarla.",
  BOOKING_PLAN_CHANGED: "La duración o los recursos han cambiado. Revisa los horarios disponibles.",
  BOOKING_SELECTION_REQUIRES_V2: "Esta propuesta requiere el motor actualizado de selección de servicios.",
};

async function relay(response: globalThis.Response, res: Response, communication = false) {
  const body = await response.text();
  if (response.ok) { res.status(response.status).type("application/json").send(body); return; }
  let issue: RpcError = {};
  try { issue = JSON.parse(body) as RpcError; } catch { /* Do not expose proxy or SQL diagnostics. */ }
  if (["PGRST202", "42883"].includes(issue.code ?? "") || communication&&issue.code==="42P01") {
    if(communication){res.status(501).json({code:"GO_MESSAGES_UNAVAILABLE",error:"Comunicación GO aún no está disponible en este servidor. El texto se conserva."});return;}
    res.status(501).json({ code: "BOOKING_NEGOTIATION_UNAVAILABLE", error: "La negociación requiere la migración revisada del servidor. La reserva y sus pagos permanecen intactos." }); return;
  }
  const status = issue.code === "23P01" || issue.code === "23505" || issue.code === "40P01" || issue.code === "40001" ? 409
    : /^PT(400|403|404|409|422)$/.test(issue.code ?? "") ? Number(issue.code!.slice(2))
    : issue.code === "42501" ? 403 : issue.code === "22023" ? 400 : response.status >= 500 ? 503 : response.status;
  const code = issue.code === "23P01" ? issue.message === "BOOKING_RESOURCE_CONFLICT" ? "BOOKING_RESOURCE_CONFLICT" : "BOOKING_CONFLICT"
    : messages[issue.message ?? ""] ? issue.message! : status === 404 ? "BOOKING_NOT_FOUND" : "BOOKING_OPERATION_FAILED";
  res.status(status).json({ code, error: messages[code] ?? (status === 404 ? "Reserva no disponible." : "No se pudo completar la operación. Actualiza la reserva antes de volver a intentarlo.") });
}

router.post("/bookings/:bookingId/change", authorizeCommunication, async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const auth = bearerHeader(req.header("authorization"));
  if (!auth.Authorization) { res.status(401).json({ error: "Authentication required" }); return; }
  const id = req.params.bookingId;
  const input = req.body;
  if (typeof id !== "string" || !uuid.test(id) || !input || typeof input !== "object" || Array.isArray(input)
    || Object.keys(input).some(key => !fields.has(key)) || !operations.has(input.operation)
    || input.requestId != null && (typeof input.requestId !== "string" || !uuid.test(input.requestId))
    || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0
    || input.proposalId != null && (typeof input.proposalId !== "string" || !uuid.test(input.proposalId))
    || input.acceptFinancialTerms != null && typeof input.acceptFinancialTerms !== "boolean"
    || input.date != null && (typeof input.date !== "string" || input.date.length > 32)) {
    res.status(400).json({ code: "BOOKING_INVALID_COMMAND", error: "Invalid booking decision or revision" }); return;
  }
  const proposing = input.operation === "propose" || input.operation === "counter";
  const selection = input.selection;
  if(selection !== undefined && (!proposing || !selection || typeof selection !== "object" || Array.isArray(selection)
    || Object.keys(selection).some(key => !["serviceIds","staffId","professionalName","durationMinutes","catalogSnapshot"].includes(key))
    || !Array.isArray(selection.serviceIds) || !selection.serviceIds.length || selection.serviceIds.length > 32
    || selection.serviceIds.some((value:unknown)=>typeof value!=="string"||!uuid.test(value))
    || selection.staffId != null && (typeof selection.staffId!=="string"||!uuid.test(selection.staffId))
    || !Number.isSafeInteger(selection.durationMinutes) || selection.durationMinutes<1 || selection.durationMinutes>10080
    || !selection.catalogSnapshot || typeof selection.catalogSnapshot!=="object" || Array.isArray(selection.catalogSnapshot)
    || JSON.stringify(selection).length>40000)){
    res.status(400).json({code:"BOOKING_INVALID_COMMAND",error:"Selección de reserva inválida."});return;
  }
  if (proposing && (typeof input.dateISO !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.dateISO)
    || typeof input.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time))
    || input.startsAt != null && (typeof input.startsAt !== "string" || !/(Z|[+-]\d{2}:\d{2})$/.test(input.startsAt) || !Number.isFinite(Date.parse(input.startsAt)))) {
    res.status(400).json({ code: "BOOKING_INVALID_LOCAL_TIME", error: "Invalid booking date or time" }); return;
  }
  // A deterministic retry key survives Reload without another client store.
  // It is NOT an authentication credential. The journal is also scoped by auth.uid().
  const digest = createHash("sha256").update(JSON.stringify([id, input.operation, input.expectedRevision,
    input.proposalId ?? null, proposing ? input.dateISO : null, proposing ? input.time : null,
    proposing ? input.startsAt ?? null : null, input.acceptFinancialTerms === true,proposing ? selection??null : null])).digest("hex");
  const requestId = input.requestId ?? digest.slice(0,8)+"-"+digest.slice(8,12)+"-5"+digest.slice(13,16)+"-8"+digest.slice(17,20)+"-"+digest.slice(20,32);
  // Caller JWT is passed through unchanged. The database is the authority for
  // identity, ownership, revision, timing, conflict checks and the transaction.
  try {
    if (res.locals?.adminUserId && (!["accept","reject"].includes(input.operation) || !input.proposalId || input.acceptFinancialTerms === true)) {
      res.status(400).json({ error: "Revisa esta operación y sus condiciones en GO Reservas." }); return;
    }
    if (!await requireOwnCommunicationBooking(req, res, id)) return;
    if(!["cancel","reject"].includes(input.operation) && !await requireBookingGapPolicy(req,res))return;
    const response = await supabaseRequest("/rest/v1/rpc/go_negotiate_booking_selection", {
      method: "POST", headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ p_booking_id: id, p_operation: input.operation, p_request_id: requestId,
        p_expected_revision: input.expectedRevision, p_proposal_id: input.proposalId ?? null,
        p_date_iso: proposing ? input.dateISO : null, p_time: proposing ? input.time : null,
        p_starts_at: proposing ? input.startsAt ?? null : null, p_financial_consent: input.acceptFinancialTerms === true,
        p_selection: proposing ? selection??null : null }),
    });
    await relay(response, res);
  } catch { res.status(503).json({ code: "BOOKING_OPERATION_UNAVAILABLE", error: "No se pudo comprobar el resultado. Actualiza o reintenta con el mismo identificador." }); }
});

// Opt-in receipt projection of the SAME bookings, preserving the legacy GET
// contract. Includes active negotiations and safe labels even after unpublish.
router.get("/bookings", authorizeCommunication, async (req: Request, res: Response, next) => {
  if (req.query.negotiation !== "1") { next(); return; }
  res.setHeader("Cache-Control", "no-store");
  const auth = bearerHeader(req.header("authorization"));
  if (!auth.Authorization) { res.status(401).json({ error: "Authentication required" }); return; }
  const businessId = req.query.business_id;
  if (res.locals?.adminUserId && businessId !== undefined) { res.status(403).json({ error: "Consulta la bandeja personal." }); return; }
  if (businessId != null && (typeof businessId !== "string" || !uuid.test(businessId))) { res.status(400).json({ error: "Invalid business" }); return; }
  try {
    const response = await supabaseRequest("/rest/v1/rpc/go_booking_receipts", {
      method: "POST", headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ p_business_id: businessId ?? null }),
    });
    if (!res.locals?.adminUserId || !response.ok) { await relay(response, res); return; }
    const rows = await response.json() as { customer_id: string }[];
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row.customer_id !== "string")) throw Error("Invalid booking receipt");
    res.json(rows.filter(row => row.customer_id === res.locals?.adminUserId));
  } catch { res.status(503).json({ code: "BOOKING_READ_UNAVAILABLE", error: "No se pudieron leer las reservas. No se ha modificado ninguna." }); }
});

// The same participant authorization as reservation receipts. The authenticated
// identity and recipient are resolved in PostgreSQL, never supplied by the UI.
async function messageActor(req:Request,res:Response):Promise<string|null>{
  if (res.locals?.adminUserId) return res.locals?.adminUserId;
  const auth=bearerHeader(req.header("authorization"));
  if(!auth.Authorization?.match(/^Bearer \S+$/)){res.status(401).json({code:"GO_MESSAGES_AUTH_REQUIRED",error:"Inicia sesión para utilizar Comunicación GO."});return null;}
  try{const response=await supabaseRequest("/auth/v1/user",{headers:auth});
    if(!response.ok){res.status([401,403].includes(response.status)?401:503).json({code:"GO_MESSAGES_AUTH_REQUIRED",error:"No se pudo comprobar la sesión."});return null;}
    const actor=await response.json() as {id?:unknown};
    if(typeof actor.id==="string"&&uuid.test(actor.id))return actor.id;
  }catch{}
  res.status(503).json({code:"GO_MESSAGES_AUTH_UNAVAILABLE",error:"No se pudo comprobar la sesión."});return null;
}
router.get("/booking-conversations", authorizeCommunication, async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const auth = bearerHeader(req.header("authorization")), id = req.query.booking_id,scope=req.query.scope,business=req.query.business_id;
  if(!auth.Authorization){res.status(401).json({error:"Authentication required"});return;}
  if (id != null && (typeof id !== "string" || !uuid.test(id))) { res.status(400).json({error:"Esta reserva local no tiene una conversación compartida en el servidor."}); return; }
  if(scope!==undefined&&(typeof scope!=="string"||!["personal","business"].includes(scope))||(scope==="business")!==(business!==undefined)||business!==undefined&&(typeof business!=="string"||!uuid.test(business))){res.status(400).json({error:"Contexto de conversación inválido."});return;}
  if (res.locals?.adminUserId && scope !== "personal") { res.status(403).json({ error: "Consulta la bandeja personal." }); return; }
  const actor=await messageActor(req,res);if(!actor)return;
  try {
    // The RPC authorizes every participant independently of catalogue visibility.
    // business_id only narrows its authorized result; it grants no membership or sender role.
    const response=await supabaseRequest("/rest/v1/rpc/go_booking_conversations", {method:"POST",headers:{...auth,"Content-Type":"application/json"},body:JSON.stringify({p_booking_id:id??null})});
    if(!response.ok||scope===undefined){await relay(response,res,true);return;}
    const rows=await response.json() as {bookingId:string;businessId:string}[];
    if(!Array.isArray(rows)||rows.some(row=>!row||!uuid.test(row.bookingId)))throw Error("Invalid conversation receipt");
    let allowed=new Set<string>();
    if(scope==="personal"){
      for(let start=0;start<rows.length;start+=100){
        const ids=rows.slice(start,start+100).map(row=>row.bookingId).join(",");
        const owned=await supabaseRequest("/rest/v1/bookings?select=id&customer_id=eq."+actor+"&id=in.("+ids+")",{headers:auth});
        if(!owned.ok){await relay(owned,res,true);return;}
        const bookings=await owned.json() as {id:string}[];if(!Array.isArray(bookings))throw Error("Invalid ownership receipt");
        for(const booking of bookings)allowed.add(booking.id);
      }
    }
    const filtered=rows.filter(row=>scope==="business"?row.businessId===business:allowed.has(row.bookingId));
    if(id&&filtered.length!==1){res.status(403).json({code:"GO_MESSAGES_FORBIDDEN",error:"Acceso no autorizado."});return;}
    res.json(filtered.map(row=>({...row,inboxScope:scope==="personal"?"personal":"business:"+business})));
  }
  catch { res.status(503).json({error:"No se pudo conectar con Comunicación GO. El texto escrito se conserva."}); }
});
router.post("/bookings/:bookingId/messages", authorizeCommunication, async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const auth = bearerHeader(req.header("authorization")), id = req.params.bookingId, input = req.body;
  if (!auth.Authorization) { res.status(401).json({error:"Authentication required"}); return; }
  if (typeof id!=="string" || !uuid.test(id) || !input || typeof input!=="object" || Array.isArray(input)
    || Object.keys(input).some(key=>!["messageId","text"].includes(key)) || typeof input.messageId!=="string" || !uuid.test(input.messageId)
    || typeof input.text!=="string" || !input.text.trim() || input.text.length>1000) { res.status(400).json({error:"Mensaje o reserva no válidos."}); return; }
  if(!await messageActor(req,res))return;
  try {
    if (!await requireOwnCommunicationBooking(req, res, id)) return;
    await relay(await supabaseRequest("/rest/v1/rpc/go_send_booking_message", {method:"POST",headers:{...auth,"Content-Type":"application/json"},body:JSON.stringify({p_booking_id:id,p_message_id:input.messageId,p_text:input.text})}),res,true); }
  catch { res.status(503).json({error:"No se pudo confirmar el envío. Tu texto se conserva; reintenta para comprobarlo sin duplicar el mensaje."}); }
});

export default router;

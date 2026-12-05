/** Composition bridge for the EXISTING GO engine. No network, persistence, sending or purchases. */
export type GoModuleOrigin = { module: 'spaces'; spaceId: string; incidentId: string; versionId: string; solutionId?: string };
export type GoModuleActionKind = 'contact' | 'professional' | 'quote' | 'purchase' | 'service' | 'schedule' | 'call';
export type GoModuleRecipient = { id?: string; kind: 'contact' | 'professional' | 'business' | 'provider'; name: string; phone?: string; email?: string; bookingId?: string; businessId?: string };
export type GoModuleAttachment = { id: string; name: string; mimeType: string; fileKey?: string; uri?: string };
export type GoModuleLocation = { label: string; surfaceId?: string; point?: { x: number; y: number; z: number }; calibratedMeters: false };
export type GoModuleInput = {
  userId: string; origin: GoModuleOrigin; kind: GoModuleActionKind;
  problem: { title: string; description?: string }; solution?: { title: string; description?: string };
  observations?: string; materials?: { name: string; quantity?: number; unit?: string; requirements?: string }[];
  deadline?: string | null; plannedFor?:string|null; reminderMinutes?:number[]; responsibleName?: string; recipient?: GoModuleRecipient;
  preferredChannel?: 'go' | 'whatsapp' | 'phone';
  location?: GoModuleLocation; selectedAttachments?: GoModuleAttachment[];
  consent: { location: boolean; attachments: boolean };
};
export type GoModuleRequest = Omit<GoModuleInput, 'selectedAttachments' | 'location'> & {
  token: string; sourceId: string; createdAt: number; expiresAt: number;
  location?: GoModuleLocation; selectedAttachments: GoModuleAttachment[];
};
/** Only this opaque token may enter router params. It never authorizes an execution. */
export type GoModuleRouteParams = { goModuleRequest: string };
export type GoModuleEvidence = 'recorded_internal' | 'channel_opened' | 'scheduled';
export type GoModuleOriginBinding = { version: 1; userId: string; sourceId: string; requestId: string; source: GoModuleOrigin; kind: GoModuleActionKind };
export type GoModuleEntrySource = GoModuleOriginBinding & { evidence: GoModuleEvidence };
export type GoModuleComposerDraft = {
  intentKey: 'generico'; intentLabel: 'GO'; type: 'GO' | 'WHATSAPP' | 'LLAMADA' | 'TAREA';
  isGeneric: true; place: string; dateISO: string; date: string; time: string; duration: string;
  contactName: string; phone: string; assignedTo: string; notes: string; detail: string;
  /** Explicit review text, never an executed request. Private URIs are kept separate. */
  reminders:number[]; shareText: string; attachments: GoModuleAttachment[]; requiresAttachmentSupport: boolean;
  moduleOrigin: GoModuleOriginBinding;
};
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const id = (v: string) => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/.test(v);
const kinds: readonly GoModuleActionKind[] = ['contact', 'professional', 'quote', 'purchase', 'service', 'schedule', 'call'];
const clean = (v: string | undefined, max: number) => {
  if (v !== undefined && typeof v !== 'string') throw Error('Revisa el texto de la acción.');
  const text = (v ?? '').trim(); if (text.length > max) throw Error('El texto de la acción es demasiado largo.'); return text;
};
function validateOrigin(origin: GoModuleOrigin) {
  if (!origin || origin.module !== 'spaces' || !id(origin.spaceId) || !id(origin.incidentId) || !id(origin.versionId)
    || origin.solutionId !== undefined && !id(origin.solutionId)) throw Error('No se pudo verificar el origen del GO.');
}
const minimalOrigin = (origin: GoModuleOrigin): GoModuleOrigin => ({ module: 'spaces', spaceId: origin.spaceId, incidentId: origin.incidentId, versionId: origin.versionId, ...(origin.solutionId ? { solutionId: origin.solutionId } : {}) });
export function sameGoModuleOrigin(a: GoModuleOrigin, b: GoModuleOrigin) {
  if (!a || !b) return false;
  return a.module === b.module && a.spaceId === b.spaceId && a.incidentId === b.incidentId
    && a.versionId === b.versionId && a.solutionId === b.solutionId;
}
export function goModuleSourceId(origin: GoModuleOrigin) {
  validateOrigin(origin);
  return 'go_module:' + [origin.module, origin.spaceId, origin.incidentId, origin.versionId, origin.solutionId ?? ''].map(encodeURIComponent).join(':');
}
function normalized(input: GoModuleInput): GoModuleInput {
  if (!id(input.userId) || !kinds.includes(input.kind) || !input.consent || typeof input.consent.location !== 'boolean'
    || typeof input.consent.attachments !== 'boolean') throw Error('No se pudo verificar la cuenta y la autorización del GO.');
  validateOrigin(input.origin);
  const problem = { title: clean(input.problem?.title, 200), description: clean(input.problem?.description, 3000) };
  if (!problem.title) throw Error('Identifica el problema antes de preparar el GO.');
  const solution = input.solution ? { title: clean(input.solution.title, 200), description: clean(input.solution.description, 3000) } : undefined;
  const materials = (input.materials ?? []).map(item => {
    const name = clean(item.name, 200); if (!name || item.quantity !== undefined && (!Number.isFinite(item.quantity) || item.quantity <= 0))
      throw Error('Revisa los materiales de la acción.');
    return { name, ...(item.quantity !== undefined ? { quantity: item.quantity } : {}), unit: clean(item.unit, 80), requirements: clean(item.requirements, 500) };
  });
  if (materials.length > 50) throw Error('Selecciona menos materiales para este GO.');
  if (input.deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(input.deadline) || !Number.isFinite(Date.parse(input.deadline+'T12:00:00Z'))
    || new Date(input.deadline+'T12:00:00Z').toISOString().slice(0,10) !== input.deadline)) throw Error('Revisa la fecha de la acción.');
  if(input.plannedFor && (!/^\d{4}-\d{2}-\d{2}$/.test(input.plannedFor)||!Number.isFinite(Date.parse(input.plannedFor+'T12:00:00Z'))||new Date(input.plannedFor+'T12:00:00Z').toISOString().slice(0,10)!==input.plannedFor))throw Error('Revisa la fecha de actuación.');
  if(input.plannedFor&&input.deadline&&input.deadline<input.plannedFor)throw Error('El plazo no puede ser anterior a la actuación.');
  const reminderMinutes=input.reminderMinutes??[];
  if(reminderMinutes.length>3||new Set(reminderMinutes).size!==reminderMinutes.length||reminderMinutes.some(n=>!Number.isSafeInteger(n)||n<=0||n>20160))throw Error('Revisa los recordatorios.');
  let recipient: GoModuleRecipient | undefined;
  if (input.recipient) {
    const r = input.recipient;
    if (!['contact', 'professional', 'business', 'provider'].includes(r.kind) || r.id !== undefined && !id(r.id)
      || r.bookingId !== undefined && !id(r.bookingId) || r.businessId !== undefined && !id(r.businessId)) throw Error('Revisa el destinatario.');
    const phone = clean(r.phone, 40), email = clean(r.email, 254), name = clean(r.name, 200);
    if (!name || phone && !/^(?:\+|00)?[\d\s().-]+$/.test(phone) || email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Revisa el destinatario y su canal de contacto.');
    recipient = { kind: r.kind, name, ...(r.id ? { id: r.id } : {}), ...(phone ? { phone } : {}), ...(email ? { email } : {}),
      ...(r.bookingId ? { bookingId: r.bookingId } : {}), ...(r.businessId ? { businessId: r.businessId } : {}) };
  }
  if (input.preferredChannel !== undefined && !['go', 'whatsapp', 'phone'].includes(input.preferredChannel)) throw Error('Canal no disponible.');
  let location: GoModuleLocation | undefined;
  if (input.consent.location && input.location) {
    const l = input.location, label = clean(l.label, 500);
    if (!label || l.calibratedMeters !== false || l.surfaceId !== undefined && !id(l.surfaceId)
      || l.point && ![l.point.x,l.point.y,l.point.z].every(Number.isFinite)) throw Error('No se pudo verificar la ubicación autorizada.');
    location = { label, calibratedMeters: false, ...(l.surfaceId ? { surfaceId: l.surfaceId } : {}),
      ...(l.point ? { point: { x:l.point.x,y:l.point.y,z:l.point.z } } : {}) };
  }
  const selectedAttachments = input.consent.attachments ? (input.selectedAttachments ?? []).map(a => {
    if (!id(a.id) || !/^image\/(?:jpeg|png|webp|heic|heif)$/.test(a.mimeType) || !clean(a.name,200)) throw Error('Revisa las fotografías seleccionadas.');
    const uri = clean(a.uri,4096), fileKey = clean(a.fileKey,2048);
    if (!uri && !fileKey || uri && !/^(?:file:|content:|https:\/\/)/.test(uri)) throw Error('La fotografía seleccionada no tiene un acceso válido.');
    return { id:a.id,name:clean(a.name,200),mimeType:a.mimeType,...(fileKey?{fileKey}:{}),...(uri?{uri}:{}) };
  }) : [];
  if (selectedAttachments.length > 10 || new Set(selectedAttachments.map(a=>a.id)).size !== selectedAttachments.length) throw Error('Selecciona hasta diez fotografías distintas.');
  // Whitelist fields: denied location/photos and unrelated private metadata are never retained.
  return { userId:input.userId,origin:minimalOrigin(input.origin),kind:input.kind,problem,...(solution?{solution}:{}),
    observations:clean(input.observations,2000),materials,deadline:input.deadline||null,plannedFor:input.plannedFor||null,reminderMinutes:[...reminderMinutes],responsibleName:clean(input.responsibleName,200),
    ...(recipient?{recipient}:{}),...(input.preferredChannel?{preferredChannel:input.preferredChannel}:{}),
    ...(location?{location}:{}),selectedAttachments,consent:{location:input.consent.location,attachments:input.consent.attachments} };
}
let sequence = 0;
const defaultToken = () => globalThis.crypto?.randomUUID?.() ?? 'go_handoff_'+Date.now().toString(36)+'_'+(++sequence).toString(36)+'_'+Math.random().toString(36).slice(2);
/** One pending, non-executing composition per account. Caller MUST invalidate on every session identity event. */
export function createGoModuleHandoff(options: { now?: () => number; token?: () => string; ttlMs?: number } = {}) {
  const pending = new Map<string, { fingerprint:string; request:GoModuleRequest }>();
  const now=options.now??Date.now, token=options.token??defaultToken, ttlMs=options.ttlMs??10*60*1000;
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0 || ttlMs > 30*60*1000) throw Error('Tiempo de preparación inválido.');
  const usedTokens = new Set<string>();
  let account:string|null=null;
  const requireAccount = (userId:string) => { if (!account || account !== userId) throw Error('La sesión ha cambiado. Vuelve a abrir la incidencia.'); };
  return {
    setSession(userId:string|null) { if (userId !== null && !id(userId)) throw Error('Cuenta inválida.'); if (account !== userId) { pending.clear(); account=userId; } },
    /** Logout/relogin for the same account must also invalidate old route tokens. */
    invalidateSession() { pending.clear(); account=null; },
    prepare(input:GoModuleInput):GoModuleRouteParams {
      requireAccount(input.userId); const value=normalized(input), fingerprint=JSON.stringify(value), previous=pending.get(input.userId);
      if (previous && previous.request.expiresAt > now()) {
        if (previous.fingerprint !== fingerprint) throw Error('Ya hay un GO preparado. Ábrelo o cancélalo antes de preparar otro.');
        return {goModuleRequest:previous.request.token};
      }
      const nonce=token(); if (!/^[a-zA-Z0-9_-]{16,120}$/.test(nonce) || usedTokens.has(nonce)) throw Error('No se pudo preparar el acceso a GO.');
      usedTokens.add(nonce);
      const createdAt=now();
      const request:GoModuleRequest={...value,token:nonce,sourceId:goModuleSourceId(value.origin),createdAt,expiresAt:createdAt+ttlMs,selectedAttachments:value.selectedAttachments??[]};
      pending.set(input.userId,{fingerprint,request:clone(request)}); return {goModuleRequest:nonce};
    },
    peek(userId:string,nonce:string,expectedOrigin?:GoModuleOrigin):GoModuleRequest {
      requireAccount(userId); const item=pending.get(userId);
      if (!item || item.request.token !== nonce) throw Error('El acceso a GO ya no está disponible. Vuelve a abrirlo desde la incidencia.');
      if (item.request.expiresAt <= now()) { pending.delete(userId); throw Error('El acceso a GO ha caducado. Vuelve a abrirlo desde la incidencia.'); }
      if (expectedOrigin && !sameGoModuleOrigin(item.request.origin,expectedOrigin)) throw Error('El GO corresponde a otra incidencia o versión.');
      return clone(item.request);
    },
    consume(userId:string,nonce:string,expectedOrigin?:GoModuleOrigin):GoModuleRequest {
      requireAccount(userId); const item=pending.get(userId);
      if (!item || item.request.token !== nonce) throw Error('El acceso a GO ya no está disponible. Vuelve a abrirlo desde la incidencia.');
      if (item.request.expiresAt <= now()) { pending.delete(userId); throw Error('El acceso a GO ha caducado. Vuelve a abrirlo desde la incidencia.'); }
      if (expectedOrigin && !sameGoModuleOrigin(item.request.origin,expectedOrigin)) throw Error('El GO corresponde a otra incidencia o versión.');
      pending.delete(userId); return clone(item.request);
    },
    cancel(userId:string,nonce:string) { requireAccount(userId); if (pending.get(userId)?.request.token !== nonce) return false; pending.delete(userId); return true; },
  };
}
export const goModuleHandoff = createGoModuleHandoff();
/** Configure from verified auth state; invalidate on sessionEvents before any route consumption. */
export const configureGoModuleSession = (userId:string|null) => goModuleHandoff.setSession(userId);
export const invalidateGoModuleSession = () => goModuleHandoff.invalidateSession();
export const stageGoModuleRequest = (input:GoModuleInput) => goModuleHandoff.prepare(input).goModuleRequest;
export const peekGoModuleRequest = (userId:string,token:string,origin?:GoModuleOrigin) => goModuleHandoff.peek(userId,token,origin);
export const consumeGoModuleRequest = (userId:string,token:string,origin?:GoModuleOrigin) => goModuleHandoff.consume(userId,token,origin);
export const cancelGoModuleRequest = (userId:string,token:string) => goModuleHandoff.cancel(userId,token);
/** Correlation only. This metadata never claims sending, delivery, purchase or completion. */
export function goModuleOriginBinding(request:GoModuleRequest):GoModuleOriginBinding {
  return {version:1,userId:request.userId,sourceId:goModuleSourceId(request.origin),requestId:request.token,source:minimalOrigin(request.origin),kind:request.kind};
}
export function goModuleEntrySource(request:GoModuleRequest,evidence:GoModuleEvidence):GoModuleEntrySource {
  if(!['recorded_internal','channel_opened','scheduled'].includes(evidence))throw Error('Falta confirmación del motor GO.');
  return {...goModuleOriginBinding(request),evidence};
}
export function goModuleComposerDraft(request:GoModuleRequest):GoModuleComposerDraft {
  const labels:Record<GoModuleActionKind,string>={contact:'Contactar',professional:'Solicitar profesional',quote:'Solicitar presupuesto',purchase:'Solicitar materiales',service:'Solicitar servicio',schedule:'Programar actuación',call:'Llamar'};
  const lines=[labels[request.kind]+' · '+request.problem.title,request.problem.description,
    request.solution ? 'Solución: '+[request.solution.title,request.solution.description].filter(Boolean).join(' · ') : '',
    request.materials?.length?'Materiales:\n'+request.materials.map(m=>'• '+[m.name,m.quantity!==undefined?String(m.quantity):'',m.unit,m.requirements].filter(Boolean).join(' · ')).join('\n'):'',
    request.deadline?'Plazo: '+request.deadline.split('-').reverse().join('/'):'',request.location?'Ubicación autorizada: '+request.location.label:'',request.observations].filter(Boolean);
  const shareText=lines.join('\n'); if(shareText.length>12000)throw Error('Reduce el texto o los materiales de este GO; el contexto original se conserva.');
  const type=request.kind==='schedule'?'TAREA':request.kind==='call'||request.preferredChannel==='phone'?'LLAMADA':request.preferredChannel==='whatsapp'?'WHATSAPP':'GO';
  return {intentKey:'generico',intentLabel:'GO',type,isGeneric:true,place:request.location?.label??'',dateISO:request.plannedFor??'',date:request.plannedFor?.split('-').reverse().join('/')??'',time:'',duration:'',
    contactName:request.recipient?.name??'',phone:request.recipient?.phone??'',assignedTo:request.responsibleName??'',
    notes:shareText,detail:'',reminders:[...(request.reminderMinutes??[])],shareText,attachments:clone(request.selectedAttachments),requiresAttachmentSupport:request.selectedAttachments.length>0,
    moduleOrigin:goModuleOriginBinding(request)};
}
export type GoModuleLinkedEntry = {id:string;ownerUserId?:string;moduleOrigin?:GoModuleEntrySource};
/** Read the real committed GO store. No fabricated receipt and no text/name matching. */
export function findRecordedGoModuleEntry<T extends GoModuleLinkedEntry>(entries:readonly T[],userId:string,source:GoModuleEntrySource):T|null {
  if(source.userId!==userId || source.sourceId!==goModuleSourceId(source.source))throw Error('No se pudo verificar el vínculo del GO.');
  const matches=entries.filter(e=>typeof e.id==='string'&&!!e.id&&e.ownerUserId===userId&&e.moduleOrigin?.version===1&&e.moduleOrigin.userId===userId
    &&e.moduleOrigin.requestId===source.requestId&&e.moduleOrigin.sourceId===source.sourceId&&e.moduleOrigin.kind===source.kind
    &&['recorded_internal','channel_opened','scheduled'].includes(e.moduleOrigin.evidence)&&sameGoModuleOrigin(e.moduleOrigin.source,source.source));
  if(matches.length>1)throw Error('Hay más de un registro para esta acción. Conserva los datos y revisa el vínculo.');
  return matches[0]??null;
}

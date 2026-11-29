import { z } from "zod";

export const boardViews = ["columns", "days", "week", "month", "undated"] as const;
const day = z.string().refine(value => { if (!value) return true;
  const at = new Date(value + "T12:00:00Z"); return /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(at.getTime()) && at.toISOString().slice(0, 10) === value;
}, "Fecha inválida");
const clock = z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/);
export const boardEntrySchema = z.object({
  id: z.string().min(1).max(160), ownerUserId: z.string().uuid(),
  taskContext: z.literal("ADMIN"), actionContext: z.literal("ADMIN"),
  kind: z.literal("sent"), type: z.literal("TAREA"), intentKey: z.string(), intentLabel: z.string(),
  color: z.string(), place: z.string(), date: z.string(), dateISO: day, time: clock,
  duration: z.string(), contactName: z.string(), phone: z.string(),
  estado: z.enum(["pendiente", "aceptado", "rechazado", "propuesto", "propuesta_pendiente"]),
  notes: z.string().min(1).max(500), detail: z.string().max(30000).optional(),
  localResolutionStatus: z.enum(["done", "pending"]).optional(), deleted: z.boolean().optional(),
  reminders: z.array(z.number().int().min(0).max(525600)).optional(), notificationsEnabled: z.boolean().optional(),
  snoozeUntil: z.number().finite().optional(), createdAt: z.number().finite().optional(),
  boardTimeZone: z.string().max(100).refine(value=>{try{new Intl.DateTimeFormat("en",{timeZone:value});return true;}catch{return false;}},"Zona horaria inválida").optional(),
  messages: z.array(z.object({ id: z.string().min(1).max(160), text: z.string().max(30000), goId: z.string().min(1).max(160), senderId: z.string().max(160),
    createdAt: z.number(), deliveryMode: z.enum(["internal", "whatsapp"]) })).optional(),
}).passthrough().refine(entry => !!entry.dateISO || !entry.time, "La hora necesita una fecha")
  .refine(entry=>!("reservationId" in entry),"Una reserva no es una tarea de Tableros")
  .refine(entry=>(entry.messages||[]).every(m=>m.goId===entry.id)&&new Set((entry.messages||[]).map(m=>m.id)).size===(entry.messages||[]).length,"Identidad de comentario inválida");
export const boardColumnSchema = z.object({ id: z.string().uuid(), title: z.string().trim().min(1).max(120), archived: z.boolean() });
export const boardCardSchema = z.object({ entry: boardEntrySchema, columnId: z.string().uuid(),
  calendarLinked: z.boolean(), archived: z.boolean(),
  development: z.object({ repository: z.string().max(300), branch: z.string().max(200), agent: z.string().max(120),
    state: z.enum(["draft", "review", "approved", "in_progress", "done"]),
    versions: z.array(z.object({ id: z.string().uuid(), instructions: z.string().min(1).max(30000),
      author: z.string().uuid(), at: z.number().int().nonnegative() })),
    // A documentary receipt never dispatches code or grants permission to execute.
    receipts: z.array(z.object({ at: z.number().int().nonnegative(), author: z.string().uuid(),
      versionId: z.string().uuid(), agent: z.string().max(120), branch: z.string().max(200),
      result: z.string().max(4000), commit: z.string().max(80) })),
  }).optional(),
});
export const boardMediaReference = z.string().regex(/^go-board-media:[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpeg|png|webp)$/i);
export const boardThemeKeys = ["go", "community", "spaces", "planning", "humanity", "economy"] as const;
const boardImage = z.union([boardMediaReference, z.string().max(900000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)]).nullable();
export const boardDocumentSchema = z.object({
  id: z.string().uuid(), ownerUserId: z.string().uuid(), profile: z.literal("ADMIN"),
  name: z.string().trim().min(1).max(160), description: z.string().max(10000),
  cover: boardImage,
  background: z.object({ theme: z.enum(boardThemeKeys), photo: boardImage }).optional(),
  origin: z.object({ kind: z.literal("roadmap"), id: z.string().min(1).max(1000),
    parentId: z.string().max(1000).nullable(), module: z.string().min(1).max(160) }).optional(),
  importedFrom: z.object({ format: z.enum(["go", "trello"]), id: z.string().min(1).max(200) }).optional(),
  archived: z.boolean(), position: z.number().finite(), version: z.number().int().nonnegative(),
  removed: z.boolean().optional(),
  columns: z.array(boardColumnSchema), cards: z.array(boardCardSchema),
  view: z.enum(boardViews), anchorDate: day.refine(Boolean),
}).superRefine((board, context) => {
  const columns = new Set(board.columns.map(c => c.id)), cards = new Set(board.cards.map(c => c.entry.id));
  if (columns.size !== board.columns.length || cards.size !== board.cards.length
    || board.cards.some(c => !columns.has(c.columnId) || c.entry.ownerUserId !== board.ownerUserId))
    context.addIssue({ code: "custom", message: "Identidad o asociación de tarea inválida" });
  for (const ref of [board.cover, board.background?.photo]) if (ref?.startsWith("go-board-media:")
    && !ref.startsWith(`go-board-media:${board.ownerUserId}/${board.id}/`))
    context.addIssue({ code: "custom", message: "La imagen privada no pertenece a este tablero" });
});
export type BoardDocument = z.infer<typeof boardDocumentSchema>;
export type BoardCard = BoardDocument["cards"][number];
export type BoardView = typeof boardViews[number];
export type BoardSummary = Pick<BoardDocument, "id" | "name" | "description" | "archived" | "position" | "version"> & Pick<Partial<BoardDocument>, "cover" | "origin" | "background">;
export function canUseGoBoards(profile: string, allowed: boolean, userId: string | null | undefined): boolean {
  return profile === "ADMIN" && allowed && !!userId;
}
export function reorderBoardItem<T extends { id: string }>(items: readonly T[], id: string, target: string): T[] {
  const from = items.findIndex(item => item.id === id), to = items.findIndex(item => item.id === target);
  if (from < 0 || to < 0) throw new Error("El elemento ya no está disponible");
  const next = [...items]; next.splice(to, 0, next.splice(from, 1)[0]); return next;
}
export function boardDatePatch(dateISO: string, time: string) {
  day.parse(dateISO); clock.parse(time);
  if (!dateISO && time) throw new Error("La hora necesita una fecha");
  return { dateISO, time, date: dateISO ? new Date(dateISO + "T12:00:00").toLocaleDateString("es-ES") : "",
    startDatetime: undefined, endDatetime: undefined };
}
/** Zoned wall-clock conversion for an explicitly timed board task. Date-only tasks never call this. */
export function boardTaskInstant(dateISO: string, time: string, zone: string): number {
  day.parse(dateISO); clock.parse(time); if(!dateISO||!time)throw Error("La tarea necesita fecha y hora para el aviso.");
  const [y,m,d]=dateISO.split("-").map(Number),[h,minute]=time.split(":").map(Number), wall=Date.UTC(y,m-1,d,h,minute);
  const formatter=new Intl.DateTimeFormat("en-GB",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const parts=(at:number)=>{const p=Object.fromEntries(formatter.formatToParts(new Date(at)).map(x=>[x.type,x.value]));return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute);};
  let instant=wall;for(let n=0;n<4;n++)instant+=wall-parts(instant);
  if(parts(instant)!==wall)throw Error("Esa hora no existe en la zona horaria elegida. Revisa la fecha y hora.");
  for(const delta of [-180,-120,-90,-60,-30,30,60,90,120,180])if(parts(instant+delta*60000)===wall)throw Error("Esa hora se repite con el cambio horario. Elige una hora inequívoca.");
  return instant;
}

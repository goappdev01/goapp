import { z } from "zod";
const id = z.string().uuid(), text = z.string().trim().min(1), task = z.string().min(1).max(160);
const boardId = { boardId: id }, card = { ...boardId, taskId: task };
export const boardReadQuerySchema=z.object({kind:z.enum(["list","board","task","history","open"]),id:id.optional(),taskId:task.optional(),search:z.string().max(160).optional(),offset:z.number().int().nonnegative().optional()}).strict();
export const boardCommandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("createBoard"), name: text.max(160), description: z.string().max(10000).optional() }),
  z.object({ action: z.literal("editBoard"), ...boardId, name: text.max(160).optional(), description: z.string().max(10000).optional(), archived: z.boolean().optional() }),
  z.object({ action: z.literal("createColumn"), ...boardId, title: text.max(120) }),
  z.object({ action: z.literal("editColumn"), ...boardId, columnId: id, title: text.max(120).optional(), archived: z.boolean().optional() }),
  z.object({ action: z.literal("reorderColumn"), ...boardId, columnId: id, position: z.number().int().nonnegative() }),
  z.object({ action: z.literal("createCard"), ...boardId, columnId: id, title: text.max(500), description: z.string().max(30000).optional(), dateISO: z.string().optional(), time: z.string().optional() }),
  z.object({ action: z.literal("editCard"), ...card, title: text.max(500).optional(), description: z.string().max(30000).optional(),
    dateISO: z.string().optional(), time: z.string().optional(), archived: z.boolean().optional(), completed: z.boolean().optional(), calendarLinked: z.boolean().optional() }),
  z.object({ action: z.literal("comment"), ...card, text: text.max(30000) }),
  z.object({ action: z.literal("moveCard"), sourceId: id, targetId: id, taskId: task, columnId: id, position: z.number().int().nonnegative() }),
]);
export type BoardCommand = z.infer<typeof boardCommandSchema>;
export const centralBoardProposalSchema = z.object({ id, contextId: id, state: z.enum(["prepared", "submitted"]),
  summary: z.string().min(1).max(60000), expiresAt: z.string(), boardIds: z.array(id), result: z.array(z.object({ id, version: z.number().int() })).optional() });
export type CentralBoardProposal = z.infer<typeof centralBoardProposalSchema>;

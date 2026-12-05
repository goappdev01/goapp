import { z } from "zod";

export const instructionReviewRequestSchema = z.object({
  instructions: z.string().max(12000).refine(text => text.trim().length > 0),
}).strict();

export const instructionReviewResultSchema = z.object({
  instructions: z.string(),
  removed: z.number().int().nonnegative(),
  charactersSaved: z.number().int().nonnegative(),
  privacyReview: z.enum(["none", "contact", "credential"]),
}).strict();

export type InstructionReview = z.infer<typeof instructionReviewResultSchema>;

const incidentalRemarks = [
  /^(?:nota para (?:ti|el usuario): )?(?:te dejo el texto listo para copiar|aquí tienes (?:el texto|la instrucción|el prompt) (?:listo|lista|preparado|preparada)(?: para copiar)?|espero que te sirva)[.!]?$/iu,
  /^(?:nota de uso personal: )?(?:(?:lo|la) (?:usaré|utilizaré)|(?:usaré|utilizaré) (?:el prompt|la instrucción)) (?:más tarde|en otro momento|cuando tenga tiempo)[.!]?$/iu,
  /^(?:nota de contexto: )?(?:trello se menciona solo como contexto de la conversación|la lista de trello es solo contexto de la conversación)[.!]?$/iu,
];
const personalDetail = /^dato privado ajeno a la tarea: mi (?:correo(?: electrónico)? personal es [\w.%+-]+@(?:[\w-]+\.)+[a-z]{2,}|teléfono personal es \+?[\d ()-]{7,24})[.!]?$/iu;
const repeatedMetadata = /^(?:[-*+] )?(?:(?:entorno autorizado|rama base|rama de trabajo|destino del pr|repositorio): [\p{L}\p{N}_.\/-]+|no (?:desplegar|publicar en producción|modificar producción|modificar main|realizar gastos))[.!]?$/iu;

function privacyReview(text: string): InstructionReview["privacyReview"] {
  // A match is a cue for the author reviewing the output, not a declaration
  // that unstructured text without a match is free of private information.
  const credential = /\b(?:api[_ -]?key|secret(?:o)?|token|password|contraseña|clave privada)\b\s*[:=]\s*(?!\$|\{|<|process\.env\b|\[|\x60(?:\$|process\.env\b))[\x60'"]?[^\s\x60'"<>]{4,}|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|\bBearer\s+[a-z0-9._~+\/-]{12,}/iu;
  if (credential.test(text)) return "credential";
  const contact = /[\w.%+-]+@[\w.-]+\.[a-z]{2,}|(?:^|[^\p{L}\p{N}])\+\d(?:[ -]?\d){7,14}\b|\b(?:teléfono|móvil|celular)\s*[:=]\s*\d(?:[ ()-]?\d){6,14}\b/iu;
  return contact.test(text) ? "contact" : "none";
}

/**
 * Compacts an instruction draft using deletion only. Unknown prose, ordering,
 * list steps, constraints, code and quoted content stay in the author's words.
 */
export function filterOperationalInstructions(source: string): InstructionReview {
  const lines = source.match(/[^\r\n]*(?:\r\n|\n|\r)|[^\r\n]+$/g) ?? [];
  const content = lines.map(line => line.replace(/(?:\r\n|\n|\r)$/, ""));
  const retained: string[] = [];
  let previousMetadata: string | undefined;
  let fence: { marker: string; length: number } | undefined;
  let removed = 0;

  for (const [index, raw] of lines.entries()) {
    const line = content[index]!;
    const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
    if (fence) {
      if (delimiter?.[1]?.[0] === fence.marker && delimiter[1].length >= fence.length && !delimiter[2]!.trim()) fence = undefined;
    } else if (delimiter?.[1]) {
      fence = { marker: delimiter[1][0]!, length: delimiter[1].length };
    } else if (line && line === line.trim()) {
      // Only a whole, standalone remark is eligible. A bullet, quote, inline
      // clause or wrapped paragraph may qualify another instruction.
      const standalone = !content[index - 1]?.trim() && !content[index + 1]?.trim();
      const incidental = standalone && (incidentalRemarks.some(pattern => pattern.test(line)) || personalDetail.test(line));
      const metadata = repeatedMetadata.test(line);
      if (incidental || (metadata && previousMetadata === line)) {
        removed++;
        continue;
      }
      previousMetadata = metadata ? line : undefined;
      retained.push(raw);
      continue;
    }
    if (fence || line.trim()) previousMetadata = undefined;
    retained.push(raw);
  }

  const instructions = removed ? retained.join("") : source;
  return { instructions, removed, charactersSaved: source.length - instructions.length, privacyReview: privacyReview(instructions) };
}

export type InstructionFilterScope = {
  userId: string;
  module: string;
  destination: "agent" | "programming-tool" | "execution-system";
};

/** A trusted preference engine resolves branches and approval before supplying a decision. */
export type InstructionFilterPreferences = {
  resolveApproved: (scope: Readonly<InstructionFilterScope>, now: number) => Promise<{
    enabled: boolean;
    priority: number;
    approvedRevision: string;
    startsAt?: number;
    expiresAt?: number;
  } | null>;
};

/** Consumer adapter. The caller authenticates the scope. It neither writes preferences nor performs actions. */
export async function reviewWithApprovedInstructionPreference(
  source: string,
  scope: Readonly<InstructionFilterScope>,
  preferences: InstructionFilterPreferences,
  now = Date.now(),
): Promise<InstructionReview | null> {
  const rule = await preferences.resolveApproved(scope, now);
  if (!rule || rule.enabled !== true || typeof rule.approvedRevision !== "string" || !rule.approvedRevision.trim()
    || !Number.isInteger(rule.priority) || rule.priority < 11 || rule.priority > 99 || rule.priority % 10 === 0
    || (rule.startsAt !== undefined && (!Number.isFinite(rule.startsAt) || now < rule.startsAt))
    || (rule.expiresAt !== undefined && (!Number.isFinite(rule.expiresAt) || now >= rule.expiresAt))) return null;
  return filterOperationalInstructions(source);
}

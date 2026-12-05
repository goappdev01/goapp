import test from "node:test";
import assert from "node:assert/strict";
import {
  filterOperationalInstructions,
  instructionReviewRequestSchema,
  instructionReviewResultSchema,
  reviewWithApprovedInstructionPreference,
} from "../../../lib/api-zod/src/instruction-review.ts";

const operation = [
  "Objetivo: documentar el flujo de altas.",
  "Alcance: cliente móvil. Si la cuenta es DEMO, usa la excepción autorizada.",
  "Dependencia: contrato de GO VISUAL #905.",
  "Mantén el piloto V1 de Peluquerías.",
  "Requiere permiso A; en caso de cambio, permiso B y confirmaciones C y D.",
  "No accedas a datos reales ni compartas información privada.",
  "Entorno autorizado: DEV.",
  "Rama base: desarrollo.",
  "Trello https://trello.com/c/fake1234 identifica la ficha de entrega.",
  "Abre un PR a desarrollo después de las pruebas, sin desplegar.",
  "Pruebas: verifica permisos, reversión y datos ficticios.",
  "Resultado esperado: lista de rutas, pruebas y SHA.",
];

test("separates incidental notes without changing any operational line, punctuation or order", () => {
  const draft = [
    "Aquí tienes la instrucción preparada para copiar.",
    "", ...operation.slice(0, 7), operation[6], "", "Lo usaré más tarde.", "",
    ...operation.slice(7), "", "Trello se menciona solo como contexto de la conversación.",
    "", "Dato privado ajeno a la tarea: mi correo personal es ejemplo@example.invalid.",
  ].join("\r\n");
  const result = filterOperationalInstructions(draft);
  assert.equal(result.removed, 5);
  assert.deepEqual(result.instructions.split("\r\n").filter(Boolean), operation);
  assert.equal(result.charactersSaved, draft.length - result.instructions.length);
  assert.equal(result.privacyReview, "none");
  assert.doesNotMatch(JSON.stringify(result), /ejemplo@example/);
  assert.ok(instructionReviewResultSchema.safeParse(result).success);
  assert.equal(filterOperationalInstructions(result.instructions).instructions, result.instructions);
});

test("doubtful fragments, unscoped personal data and ordering remain intact", () => {
  const draft = [
    "Nota para el usuario: autoriza los permisos A–D para publicar.",
    "Más tarde, solo tras la confirmación de Nelson, abre el PR.",
    "Trello es el destino de la comprobación.",
    "Dato privado ajeno a la tarea: mi correo personal es otro@example.invalid, pero sirve para la notificación de prueba.",
    "Incluye en los casos el correo ficticio demo@example.invalid.",
    "   Lo usaré más tarde.",
    "", "> Lo usaré más tarde.", "",
    "1. Añade una unidad.", "2. Añade una unidad.",
    "- Repite la comprobación.", "- Repite la comprobación.",
    "", "~~~/example", "", "Lo usaré más tarde.", "", "Entorno autorizado: DEV.", "Entorno autorizado: DEV.", "~~~",
    "", "Nota para el usuario: espero que te sirva", "si conservas la confirmación inequívoca.",
  ].join("\n");
  assert.deepEqual(filterOperationalInstructions(draft), {
    instructions: draft, removed: 0, charactersSaved: 0, privacyReview: "contact",
  });
});

test("does not deduplicate across distinct scopes or flatten ambiguous code", () => {
  const draft = [
    "Si es Calendario:", "Entorno autorizado: DEV.", "Si es GO Tableros:", "Entorno autorizado: DEV.",
    "", "```text", "", "Dato privado ajeno a la tarea: mi teléfono personal es +34000000000.", "",
    "Rama base: desarrollo.", "Rama base: desarrollo.", "```", "No desplegar.",
  ].join("\n");
  assert.equal(filterOperationalInstructions(draft).instructions, draft);
});

test("flags recognizable credential values while keeping required configuration references", () => {
  const config = ['Clave privada: process.env.APP_SECRET', 'token: `$GO_TOKEN`', 'Permisos A–D vigentes.'].join("\n");
  assert.equal(filterOperationalInstructions(config).privacyReview, "none");
  const secret = "Objetivo: preparar documentación.\nAPI_KEY=example-fake-test-value";
  assert.deepEqual(filterOperationalInstructions(secret),
    { instructions: secret, removed: 0, charactersSaved: 0, privacyReview: "credential" });
});

test("only the selected instruction text crosses the review boundary", () => {
  for (const body of [
    {}, { instructions: " " }, { instructions: "a".repeat(12001) },
    { instructions: "x", conversation: ["private"] }, { instructions: "x", userId: "another" },
    { instructions: "x", direction: "send" }, { instructions: "x", priority: 99 },
  ]) assert.equal(instructionReviewRequestSchema.safeParse(body).success, false);
  assert.deepEqual(instructionReviewRequestSchema.parse({ instructions: "  Texto\r\n" }), { instructions: "  Texto\r\n" });
});

test("two modules can reuse the filter with a resolved, account-scoped, active and approved preference", async () => {
  const draft = "Lo usaré más tarde.\n\nRama base: desarrollo.";
  const now = 100;
  const scoped = { userId: "demo-a", module: "tableros", destination: "agent" };
  const enabled = { enabled: true, priority: 91, approvedRevision: "v2", startsAt: 50, expiresAt: 101 };
  const scopes = [];
  const resolver = {
    async resolveApproved(scope, at) { scopes.push({ ...scope, at }); return scope.userId === "demo-a" ? enabled : null; },
  };
  assert.equal((await reviewWithApprovedInstructionPreference(draft, scoped, resolver, now)).removed, 1);
  assert.equal((await reviewWithApprovedInstructionPreference(draft, { ...scoped, module: "reservas", destination: "programming-tool" }, resolver, now)).removed, 1);
  assert.equal(await reviewWithApprovedInstructionPreference(draft, { ...scoped, userId: "demo-b" }, resolver, now), null);
  assert.equal(await reviewWithApprovedInstructionPreference(draft, scoped, resolver, 101), null);
  assert.deepEqual(scopes.map(scope => scope.module), ["tableros", "reservas", "tableros", "tableros"]);
  for (const changes of [{ enabled: false }, { approvedRevision: " " }, { priority: 20 }, { priority: 100 }, { startsAt: 101 }, { expiresAt: NaN }]) {
    const preferences = { resolveApproved: async () => ({ ...enabled, ...changes }) };
    assert.equal(await reviewWithApprovedInstructionPreference(draft, scoped, preferences, now), null);
  }
  await assert.rejects(() => reviewWithApprovedInstructionPreference(draft, scoped, {
    resolveApproved: async () => { throw Error("No se pudieron leer las preferencias"); },
  }, now), /preferencias/);
});

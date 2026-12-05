import {
  catalogEditorItemSchema, catalogStructureScopeSchema, catalogStructureTree, inspectGoVisualSelection, validateCatalogEditorSave, validateGoVisualDocument,
  type CatalogEditorItem, type CatalogEditorSave, type CatalogEditorSnapshot, type CatalogStructure, type CatalogStructureScope,
  type GoVisualDocument, type GoVisualSelection,
} from "@workspace/api-zod";

type Scope = Extract<CatalogStructureScope, { kind: "owner-document" }>;
export type CatalogueTarget = { scope: Scope; activity: string; businessName: string };
export type GeneratedCatalogue = {
  items: CatalogEditorItem[]; catalog: CatalogStructure; document: GoVisualDocument;
  illustration: "nails" | "courts"; reviewedValues: "estimate";
  sources: { title: string; url: string; verifiedOn: string; evidence: string }[];
  salesModes: string[]; resourceIdeas: string[]; pending: string[];
};
type Phase = "research" | "generation" | "validation" | "storage";
export type CataloguePhaseUsage = {
  source: "simulated" | "measured" | "estimated";
  calls: number; tools: number; retries: number; images: number;
  inputTokens: number | null; outputTokens: number | null;
  costMinor: number | null; currency: string | null; rateReference: string | null;
};
const simulatedUsage: CataloguePhaseUsage = { source: "simulated", calls: 0, tools: 0, retries: 0, images: 0,
  inputTokens: null, outputTokens: null, costMinor: 0, currency: null, rateReference: null };
type Job = {
  version: 1; id: string; target: CatalogueTarget; status: "running" | "interrupted" | "cancelled" | "failed" | "ready";
  phases: Partial<Record<Phase, number>>; usage: Partial<Record<Phase, CataloguePhaseUsage>>; elapsedMs: number;
  draft?: GeneratedCatalogue; selection?: GoVisualSelection; revision: number; lastEditId?: string;
};
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
export type CatalogGenerationEngine = (target: CatalogueTarget, phase: (value: Phase, usage?: CataloguePhaseUsage) => Promise<void>, signal: AbortSignal) => Promise<GeneratedCatalogue>;
const locks = new Set<string>();
const nextId = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
  const n = Math.floor(Math.random() * 16);
  return (c === "x" ? n : (n & 3) | 8).toString(16);
});
const emptySelection = (document: GoVisualDocument): GoVisualSelection => ({ documentId: document.id, revision: document.revision, zones: [] });
const asVisualItems = (scope: Scope, items: CatalogEditorItem[]) => items.map(item => ({ ...item, businessId: scope.businessId }));

function validateDraft(draft: GeneratedCatalogue, target: CatalogueTarget, selection: GoVisualSelection) {
  if (draft.reviewedValues !== "estimate" || !["nails", "courts"].includes(draft.illustration)
    || draft.document.state !== "draft" || !draft.items.length || draft.items.length > 500) throw Error("El resultado no es un borrador de prueba válido.");
  const items = draft.items.map(value => catalogEditorItemSchema.parse(value));
  const names = items.map(item => item.name.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim());
  if (items.some(item => !item.private || item.photos.length) || new Set(items.map(item => item.id)).size !== items.length
    || new Set(names).size !== names.length) throw Error("Hay fichas duplicadas o datos incompatibles con el ensayo local.");
  if (!draft.sources.length || draft.sources.length > 30 || draft.sources.some(source => {
    const url = new URL(source.url);
    return url.protocol !== "https:" || !!url.username || !!url.password || !/^\d{4}-\d{2}-\d{2}$/.test(source.verifiedOn)
      || !source.title || !source.evidence;
  })) throw Error("Faltan fuentes públicas verificadas.");
  const document = validateGoVisualDocument(draft.document, target.scope, draft.catalog, asVisualItems(target.scope, items));
  inspectGoVisualSelection(document, selection, draft.catalog);
  return { ...draft, items, document };
}

/** A local review envelope, never a catalogue repository for commerce or a cross-device queue. */
export function createCatalogueGenerationRepository(storage: Storage, target: CatalogueTarget,
  authorize: (requireEmpty: boolean) => Promise<void>, engine: CatalogGenerationEngine) {
  const scope = catalogStructureScopeSchema.parse(target.scope);
  if (scope.kind !== "owner-document") throw Error("El ensayo requiere un documento DEMO privado.");
  target = { ...target, scope };
  const key = "go:catalogue-generation:demo:v1:" + encodeURIComponent(target.scope.ownerUserId) + ":" + encodeURIComponent(target.scope.businessId);
  async function exclusive<T>(work: () => Promise<T>) {
    if (locks.has(key)) throw Error("Ya hay una operación sobre este catálogo. Espera o vuelve a abrirlo.");
    locks.add(key);
    try { return await work(); } finally { locks.delete(key); }
  }
  async function read() {
    await authorize(false);
    const raw = await storage.getItem(key);
    await authorize(false);
    if (!raw) return null;
    try {
      const job = JSON.parse(raw) as Job;
      if (job.version !== 1 || job.target.activity !== target.activity
        || JSON.stringify(job.target.scope) !== JSON.stringify(target.scope) || !/^[a-f0-9-]{36}$/.test(job.id)
        || !["running", "interrupted", "cancelled", "failed", "ready"].includes(job.status)
        || !Number.isSafeInteger(job.revision) || job.revision < 0 || !Number.isFinite(job.elapsedMs)) throw Error("Invalid job");
      if (job.status === "ready") {
        if (!job.selection || !job.draft) throw Error("Incomplete draft");
        job.draft = validateDraft(job.draft, target, job.selection);
      } else if (job.draft || job.selection) throw Error("Unexpected draft");
      return job;
    } catch { throw Error("El borrador guardado no se puede validar. Se conserva sin sobrescribir."); }
  }
  async function write(job: Job, requireEmpty = false, signal?: AbortSignal) {
    await authorize(requireEmpty);
    if (signal?.aborted) throw Error("Generación cancelada.");
    await storage.setItem(key, JSON.stringify(job));
    await authorize(false);
    return job;
  }
  const token = (job: Job) => job.id.replace(/-/g, "");
  function snapshot(job: Job): CatalogEditorSnapshot {
    if (!job.draft) throw Error("Genera primero un borrador.");
    return { scope: target.scope, graph: job.draft.catalog, items: job.draft.items, catalogToken: token(job),
      activity: { activity: target.activity, sector: "belleza" }, capabilities: { edit: true, operationalRules: false } };
  }
  async function ready() {
    const job = await read();
    if (job?.status !== "ready" || !job.draft || !job.selection) throw Error("Todavía no hay un catálogo preparado.");
    return { ...job, draft: job.draft, selection: job.selection };
  }
  return {
    async load() {
      const job = await read();
      return job?.status === "running" && !locks.has(key) ? { ...job, status: "interrupted" as const } : job;
    },
    generate(signal: AbortSignal, progress: (phase: Phase) => void) {
      return exclusive(async () => {
        const previous = await read();
        if (previous?.status === "ready") return previous;
        await authorize(true);
        const start = Date.now();
        let phaseStarted = start, phase: Phase | undefined;
        const job: Job = { version: 1, id: previous?.id ?? nextId(), target, status: "running", phases: {}, usage: {}, revision: 0, elapsedMs: 0 };
        const check = () => { if (signal.aborted) throw Error("Generación cancelada."); };
        const report = async (value: Phase, usage = simulatedUsage) => {
          check();
          if (phase) job.phases[phase] = Date.now() - phaseStarted;
          phase = value; phaseStarted = Date.now();
          job.usage[value] = { ...usage };
          await write(job, true, signal);
          check();
          progress(value);
        };
        try {
          const output = await engine(target, report, signal);
          const selection = emptySelection(output.document);
          const draft = validateDraft(output, target, selection);
          await report("storage");
          // Cancellation applies until the single local commit reaches storage.
          job.phases.storage = Date.now() - phaseStarted;
          return await write({ ...job, status: "ready", draft, selection, revision: 1, elapsedMs: Date.now() - start }, true, signal);
        } catch (error) {
          const persisted = await read().catch(() => null);
          if (persisted?.status === "ready" && persisted.id === job.id) return persisted;
          await write({ ...job, status: signal.aborted ? "cancelled" : "failed", elapsedMs: Date.now() - start }).catch(() => {});
          throw error;
        }
      });
    },
    saveVisual(revision: number, document: GoVisualDocument, selection: GoVisualSelection) {
      return exclusive(async () => {
        const job = await ready();
        if (job.revision !== revision || document.id !== job.draft.document.id || document.revision !== job.draft.document.revision)
          throw Error("El borrador cambió. Vuelve a abrir la revisión.");
        const draft = validateDraft({ ...job.draft, document }, target, selection);
        return write({ ...job, draft, selection, revision: job.revision + 1 });
      });
    },
    editor: {
      async read() { return snapshot(await ready()); },
      save(_base: CatalogEditorSnapshot, input: CatalogEditorSave) {
        return exclusive(async () => {
          const job = await ready();
          if (job.lastEditId === input.requestId) return snapshot(job);
          const command = validateCatalogEditorSave(input, snapshot(job));
          const byId = new Map(job.draft.items.map(item => [item.id, item]));
          for (const item of command.changes) byId.set(item.id, item);
          const catalog = { ...command.graph, revision: command.expectedRevision + 1 };
          const activeOffers = catalogStructureTree(catalog).flatMap(group => group.subgroups.flatMap(subgroup => subgroup.memberships));
          const knownOffers = new Set(activeOffers.map(member => member.id));
          const document: GoVisualDocument = { ...job.draft.document, revision: job.draft.document.revision + 1, catalogRevision: catalog.revision,
            groups: job.draft.document.groups.map(group => ({ ...group,
              offerMembershipIds: catalog.subgroups.some(subgroup => subgroup.id === "option-" + group.id)
                ? activeOffers.filter(member => member.subgroupId === "option-" + group.id).map(member => member.id)
                : group.offerMembershipIds.filter(id => knownOffers.has(id)),
            })),
            rules: job.draft.document.rules.filter(rule => [rule.offerMembershipId, ...rule.requires, ...rule.excludes].every(id => knownOffers.has(id))),
          };
          const selection = { ...job.selection, revision: document.revision,
            zones: job.selection.zones.map(zone => ({ ...zone, offerMembershipIds: zone.offerMembershipIds.filter(id => knownOffers.has(id)) })) };
          const draft = validateDraft({ ...job.draft, catalog, items: [...byId.values()], document }, target, selection);
          return snapshot(await write({ ...job, lastEditId: command.requestId, draft, selection, revision: job.revision + 1 }));
        });
      },
      async organize() { throw Error("La generación simulada ya organiza este catálogo."); },
    },
  };
}

export type CatalogueGenerationJob = Awaited<ReturnType<ReturnType<typeof createCatalogueGenerationRepository>["load"]>>;

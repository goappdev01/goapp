import {
  inspectGoVisualSelection,
  validateGoVisualDocument,
  type CatalogItemIdentity,
  type CatalogStructure,
  type GoVisualDocument,
  type GoVisualSelection,
} from "@workspace/api-zod";

/** Injected storage only: this module has no session, environment or production repository access. */
export interface GoVisualExampleDraftStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}
export type GoVisualExampleDraftIdentity = () => Promise<string | null>;
export interface GoVisualExampleDraftFixture {
  id: string;
  templateRevision: number;
  document: GoVisualDocument;
  catalog: CatalogStructure;
  items: readonly CatalogItemIdentity[];
  resources?: ReadonlySet<string>;
}
export interface GoVisualExampleDraft {
  draftRevision: number;
  document: GoVisualDocument;
  selection: GoVisualSelection;
}
export type GoVisualExampleDraftNext = Pick<GoVisualExampleDraft, "document" | "selection">;

export class GoVisualExampleDraftError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "GoVisualExampleDraftError";
  }
}
const fail = (code: string, message: string): never => { throw new GoVisualExampleDraftError(code, message); };
const dangerousNames = new Set(["__proto__", "prototype", "constructor"]);
const validId = (value: unknown): value is string => typeof value === "string" && value.length > 0
  && value.length <= 1024 && value.trim() === value && !/[\u0000-\u001f]/.test(value) && !dangerousNames.has(value);
const revision = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/** Shared across repository instances in this JS runtime. This is not a cross-device transaction. */
const keyLocks = new Map<string, Promise<void>>();
async function withKeyLock<T>(key: string, action: () => Promise<T>): Promise<T> {
  const previous = keyLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  keyLocks.set(key, pending);
  await previous;
  try { return await action(); }
  finally {
    release();
    if (keyLocks.get(key) === pending) keyLocks.delete(key);
  }
}

function keyFor(account: string, example: GoVisualExampleDraftFixture): string {
  if (!validId(account) || !validId(example.id) || !revision(example.templateRevision)) {
    fail("VISUAL_EXAMPLE_SCOPE_INVALID", "La cuenta o la versión del ejemplo no es válida.");
  }
  return `go:visual:examples:draft:v1:${encodeURIComponent(account)}:${encodeURIComponent(example.id)}:${example.templateRevision}`;
}

function validateState(example: GoVisualExampleDraftFixture, value: GoVisualExampleDraftNext): GoVisualExampleDraftNext {
  const document = validateGoVisualDocument(value.document, example.document.scope, example.catalog, example.items, example.resources);
  if (document.id !== example.document.id || document.revision !== example.document.revision || document.state !== "draft") {
    fail("VISUAL_EXAMPLE_TEMPLATE_STALE", "El borrador no corresponde a esta versión del ejemplo. Recarga el ejemplo antes de continuar.");
  }
  const { selection } = inspectGoVisualSelection(document, value.selection, example.catalog);
  // Incomplete choices and rule issues remain in the draft; inspection never invents or drops choices.
  return { document, selection };
}
function seed(example: GoVisualExampleDraftFixture): GoVisualExampleDraft {
  const value = validateState(example, { document: example.document,
    selection: { documentId: example.document.id, revision: example.document.revision, zones: [] } });
  return { draftRevision: 0, ...value };
}

function captureExample(example: GoVisualExampleDraftFixture): GoVisualExampleDraftFixture {
  // The host may switch templates while IO is pending. Keep this operation tied to its initial fixture.
  return { id: example.id, templateRevision: example.templateRevision, document: seed(example).document,
    catalog: JSON.parse(JSON.stringify(example.catalog)) as CatalogStructure,
    items: example.items.map(item => ({ ...item })),
    resources: example.resources ? new Set(example.resources) : undefined };
}
function parseStored(raw: string, account: string, example: GoVisualExampleDraftFixture): GoVisualExampleDraft {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw, (key, value: unknown) => {
      if (dangerousNames.has(key)) throw Error("Forbidden object key");
      return value;
    });
  } catch {
    return fail("VISUAL_EXAMPLE_DRAFT_CORRUPT", "No se puede leer el borrador local del ejemplo. Se conserva sin sobrescribirlo.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return fail("VISUAL_EXAMPLE_DRAFT_CORRUPT", "El borrador local no es válido y se conserva sin sobrescribirlo.");
  }
  const stored = parsed as Record<string, unknown>;
  const allowed = ["version", "accountId", "exampleId", "templateRevision", "draftRevision", "document", "selection"];
  if (Object.keys(stored).length !== allowed.length || Object.keys(stored).some(key => !allowed.includes(key))
    || stored.version !== 1 || stored.accountId !== account || stored.exampleId !== example.id
    || !revision(stored.draftRevision) || stored.draftRevision === 0) {
    return fail("VISUAL_EXAMPLE_DRAFT_CORRUPT", "El borrador local no corresponde a esta cuenta o ejemplo. Se conserva sin sobrescribirlo.");
  }
  if (stored.templateRevision !== example.templateRevision) {
    return fail("VISUAL_EXAMPLE_TEMPLATE_STALE", "El borrador local pertenece a otra versión de la plantilla. Se conserva sin sobrescribirlo.");
  }
  try {
    return { draftRevision: stored.draftRevision, ...validateState(example, {
      document: stored.document as GoVisualDocument, selection: stored.selection as GoVisualSelection,
    }) };
  } catch (error) {
    if (error instanceof GoVisualExampleDraftError) throw error;
    return fail("VISUAL_EXAMPLE_DRAFT_CORRUPT", "El contenido del borrador local no es válido. Se conserva sin sobrescribirlo.");
  }
}

/** Local EXAMPLE drafts only. Catalogues/items/resources are supplied fixtures and are never stored.
 * The in-runtime lock plus expected revision prevents stale writes between these repositories;
 * getItem/setItem (including AsyncStorage) do not provide atomic CAS between processes/devices.
 * Failed operations return no acknowledgement: the host must retain its last confirmed state. */
export function createGoVisualExampleDraftRepository(
  storage: GoVisualExampleDraftStorage,
  identity: GoVisualExampleDraftIdentity,
) {
  const assertAccount = async (account: string) => {
    if (await identity() !== account) {
      fail("VISUAL_EXAMPLE_ACCOUNT_CHANGED", "La cuenta ha cambiado. Vuelve a abrir el ejemplo para continuar con seguridad.");
    }
  };
  return {
    async load(account: string, example: GoVisualExampleDraftFixture): Promise<GoVisualExampleDraft> {
      const key = keyFor(account, example);
      example = captureExample(example);
      seed(example);
      return withKeyLock(key, async () => {
        await assertAccount(account);
        const raw = await storage.getItem(key);
        await assertAccount(account);
        return raw === null ? seed(example) : parseStored(raw, account, example);
      });
    },
    async save(account: string, example: GoVisualExampleDraftFixture, previousDraftRevision: number,
      next: GoVisualExampleDraftNext): Promise<GoVisualExampleDraft> {
      const key = keyFor(account, example);
      example = captureExample(example);
      if (!revision(previousDraftRevision) || previousDraftRevision === Number.MAX_SAFE_INTEGER) {
        return fail("VISUAL_EXAMPLE_REVISION_INVALID", "La revisión del borrador no es válida. Recarga el ejemplo antes de guardar.");
      }
      seed(example);
      // Capture the proposed value before waiting for another operation; never mutate host state.
      const snapshot = validateState(example, next);
      return withKeyLock(key, async () => {
        await assertAccount(account);
        const raw = await storage.getItem(key);
        await assertAccount(account);
        const current = raw === null ? seed(example) : parseStored(raw, account, example);
        if (current.draftRevision !== previousDraftRevision) {
          return fail("VISUAL_EXAMPLE_DRAFT_CONFLICT", "Hay un borrador local más reciente. Recarga el ejemplo antes de reintentar.");
        }
        const confirmed = { draftRevision: previousDraftRevision + 1, ...validateState(example, snapshot) };
        const serialized = JSON.stringify({ version: 1, accountId: account, exampleId: example.id,
          templateRevision: example.templateRevision, ...confirmed });
        await assertAccount(account);
        await storage.setItem(key, serialized);
        await assertAccount(account);
        return parseStored(serialized, account, example);
      });
    },
  };
}


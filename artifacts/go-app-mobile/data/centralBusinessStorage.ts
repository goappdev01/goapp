/** Remote authority for the existing owner/company documents. Original device records are never rewritten. */
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
export type BusinessDocument = { revision: number; payload: unknown | null };
export type BusinessDocumentTransport = {
  read(document: string): Promise<BusinessDocument>;
  write(document: string, payload: unknown, expectedRevision: number): Promise<BusinessDocument>;
};
export type BusinessRecoveryDiagnostic = {
  code: "local_directory_backup" | "local_directory_unreadable" | "local_document_backup"
    | "local_document_unavailable" | "local_version_preserved" | "local_document_unreadable";
  document: string;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const stable = (value: unknown): string => JSON.stringify(value, (_key, item) => item && typeof item === "object" && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a],[b]) => a.localeCompare(b))) : item);
export function createCentralBusinessStorage(options: {
  ownerUserId: string; local: Storage; remote: BusinessDocumentTransport; canUse: () => boolean;
  onRecoveryDiagnostic?: (diagnostic: BusinessRecoveryDiagnostic) => void;
  normalizeLocal?: (document: string, raw: string) => Promise<unknown>;
}) {
  const { ownerUserId: owner, local, remote } = options;
  if (!uuid.test(owner)) throw new Error("Identidad de empresa no válida.");
  const prefix = `go_owner_business_demo_v1:${owner.toLowerCase()}`;
  const observed = new Map<string, BusinessDocument>();
  const rawWrites = new Map<string, string>();
  let preparing: Promise<void> | undefined;
  const diagnostics = new Map<string, BusinessRecoveryDiagnostic>();
  const diagnose = (code: BusinessRecoveryDiagnostic["code"], document: string) => {
    const key = code + ":" + document;
    if (diagnostics.has(key)) return;
    const diagnostic = { code, document }; diagnostics.set(key, diagnostic);
    // Diagnostics are not instructions to interrupt the user, and cannot change recovery outcomes.
    try { options.onRecoveryDiagnostic?.({ ...diagnostic }); } catch {}
  };
  const allowed = () => { if (!options.canUse()) throw new Error("La sesión propietaria ha cambiado."); };
  const documentId = (key: string) => {
    const suffix = key === prefix ? "legacy" : key.startsWith(prefix + ":") ? key.slice(prefix.length + 1) : "";
    if (suffix !== "catalog" && suffix !== "legacy" && !uuid.test(suffix)) throw new Error("Documento de otra empresa o cuenta.");
    return suffix;
  };
  const read = async (id: string) => {
    allowed(); const result = await remote.read(id); allowed();
    if (!Number.isSafeInteger(result.revision) || result.revision < 0 || (result.revision === 0) !== (result.payload === null))
      throw new Error("Respuesta de sincronización de empresa no válida.");
    observed.set(id, result); return result;
  };
  const write = async (id: string, payload: unknown, revision: number) => {
    allowed(); const result = await remote.write(id, payload, revision); allowed();
    if (result.revision !== revision + 1 || stable(result.payload) !== stable(payload))
      throw new Error("El servidor no ha confirmado la configuración guardada.");
    observed.set(id, result); return result;
  };
  const meaningful = (data: any) => !!data && (!!data.config?.businessName || !!data.config?.sectorId
    || !!data.config?.subId || !!data.config?.address || !!data.config?.completedSteps?.length
    || !!data.config?.plantillaItems?.length || !!data.config?.services?.length || !!data.config?.catalogProducts?.length
    || !!data.config?.phone || !!data.config?.mobile || !!data.config?.whatsapp || !!data.config?.coordinates
    || !!data.config?.cartaUrl || !!data.config?.countryCode || !!Object.keys(data.config?.daySchedules ?? {}).length
    || !!Object.keys(data.config?.staffSchedules ?? {}).length || !!data.plan || !!data.bookings?.length
    || !!data.reservations?.length || !!data.entries?.length
    || !!data.config?.openFrom && data.config.openFrom !== "09:00" || !!data.config?.openTo && data.config.openTo !== "20:00"
    || !!data.config?.activeDays && JSON.stringify(data.config.activeDays) !== "[0,1,2,3,4]");
  // Upload legacy device documents before publishing directory references. Never replace an existing remote document.
  const migrate = async () => {
    // Check the authority before interpreting historical device records.
    const centralDirectory = (await read("catalog")).payload as { companies?: { id: string }[] } | null;
    const centrallyListed = (id: string) => centralDirectory?.companies?.some(company => company.id === id) === true;
    allowed(); const mainDirectory = await local.getItem(prefix + ":catalog"); allowed();
    const directoryRaw = mainDirectory ?? await local.getItem(prefix + ":catalog:backup"); allowed();
    if (!mainDirectory && directoryRaw) diagnose("local_directory_backup", "catalog");
    let directory;
    try {
      directory = directoryRaw ? JSON.parse(directoryRaw) : null;
      if (directory && (directory.version !== 1 || directory.ownerUserId !== owner || !Array.isArray(directory.companies))) throw Error();
    } catch {
      diagnose("local_directory_unreadable", "catalog");
      if (centralDirectory) return; // A broken historical index must not hide valid central companies.
      throw new Error("No se pudo recuperar el índice de tus empresas. Los datos se conservan; revisa tu copia anterior.");
    }
    if (!directory) {
      const legacy = await local.getItem(prefix) ?? await local.getItem(prefix + ":backup"); allowed();
      try {
        const data = legacy ? JSON.parse(legacy) : null;
        if (meaningful(data)) directory = { version: 1, ownerUserId: owner, selected: "legacy",
          companies: [{ id: "legacy", name: data.config?.businessName ?? "", archived: false, createdAt: 0 }] };
      } catch {
        diagnose("local_document_unreadable", "legacy");
        if (!centralDirectory) throw new Error("No se pudo recuperar la copia anterior de tu empresa. Los datos se conservan sin modificar.");
      }
    }
    if (!directory) return; // A new tablet must not publish a replacement empty business.
    const adopted: any[] = [], markers: Array<[string,string]> = [];
    for (const company of directory.companies) {
      const id = company.id as string;
      if (id !== "legacy" && !uuid.test(id)) throw new Error("Empresa local no válida. Se conserva sin modificar.");
      const key = id === "legacy" ? prefix : prefix + ":" + id;
      const main = await local.getItem(key); allowed();
      const raw = main ?? await local.getItem(key + ":backup"); allowed();
      if (!raw) { diagnose("local_document_unavailable", id); continue; }
      if (!main) diagnose("local_document_backup", id);
      const markerKey = key + ":central-adopted", reviewedKey = key + ":central-reviewed";
      // A receipt acknowledges this exact historical version; it is never used as company data.
      if (centrallyListed(id) && (await local.getItem(markerKey) === raw || await local.getItem(reviewedKey) === raw)) continue;
      const current = await read(id);
      let payload;
      try {
        payload = options.normalizeLocal ? await options.normalizeLocal(id, raw) : JSON.parse(raw); allowed();
        if (!payload || typeof payload !== "object" || !("ownerUserId" in payload) || payload.ownerUserId !== owner
          || !("version" in payload) || payload.version !== 1) throw new Error("Documento local de otra cuenta.");
      } catch (error) {
        allowed(); diagnose("local_document_unreadable", id);
        if (current.payload && centrallyListed(id)) { markers.push([reviewedKey, raw]); continue; }
        throw error;
      }
      if (id === "legacy" && !meaningful(payload)) continue;
      if (!current.payload) {
        try { await write(id, payload, 0); }
        catch (error) {
          const concurrent = await read(id);
          if (!concurrent.payload || stable(concurrent.payload) !== stable(payload)) throw error;
        }
      } else if (stable(current.payload) !== stable(payload)) {
        diagnose("local_version_preserved", id);
        if (centrallyListed(id)) markers.push([reviewedKey, raw]);
        continue;
      }
      // This metadata records adoption, not a backup or replacement of the original record.
      markers.push([markerKey,raw]); adopted.push(company);
    }
    if (adopted.length) {
      // Concurrent directory additions are merged by stable ID; existing names, archives and selection win.
      for (let attempt = 0; attempt < 3; attempt++) {
        const current = await read("catalog");
        const existing = current.payload as typeof directory;
        const companies = [...(existing?.companies ?? [])];
        for (const company of adopted) if (!companies.some(row => row.id === company.id)) companies.push(company);
        const selected = existing?.selected ?? (companies.some(row => row.id === directory.selected && !row.archived)
          ? directory.selected : companies.find(row => !row.archived)?.id);
        if (!selected) break;
        const merged = { version: 1, ownerUserId: owner, selected, companies };
        if (stable(merged) === stable(existing)) break;
        try { await write("catalog", merged, current.revision); break; }
        catch (error) { if (attempt === 2 || (error as { status?: number }).status !== 409) throw error; }
      }
    }
    for (const [key,raw] of markers) { await local.setItem(key,raw); allowed(); }
  };
  const prepare = () => {
    if (!preparing) preparing = migrate().catch(error => { preparing = undefined; throw error; });
    return preparing;
  };
  return {
    prepare,
    getRecoveryDiagnostics: () => [...diagnostics.values()].map(item => ({ ...item })),
    async getItem(key: string): Promise<string | null> {
      allowed();
      if (key.endsWith(":backup")) {
        documentId(key.slice(0, -7));
        const raw = await local.getItem(key + ":central") ?? await local.getItem(key); allowed(); return raw;
      }
      const id = documentId(key); await prepare(); const result = await read(id);
      if (!result.payload) {
        const directory = observed.get("catalog")?.payload as { companies?: { id: string }[] } | null | undefined;
        if (id !== "catalog" && directory?.companies?.some(company => company.id === id))
          throw new Error("No se pudo recuperar una empresa guardada. No se ha creado ni reemplazado su configuración. Reintenta la sincronización.");
        return null;
      }
      const raw = rawWrites.get(id);
      return raw && stable(JSON.parse(raw)) === stable(result.payload) ? raw : JSON.stringify(result.payload);
    },
    async setItem(key: string, value: string): Promise<void> {
      allowed();
      if (key.endsWith(":backup")) { documentId(key.slice(0, -7)); await local.setItem(key + ":central", value); allowed(); return; }
      const id = documentId(key); await prepare();
      const before = observed.get(id) ?? await read(id);
      // No automatic retry of a mutation: a conflict must not overwrite another device's changes.
      await write(id, JSON.parse(value), before.revision); rawWrites.set(id, value);
    },
  };
}

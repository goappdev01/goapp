import { createHash } from "node:crypto";
import {
  mkdir,
  open,
  readFile,
  writeFile,
  rename,
  unlink,
  readdir,
} from "node:fs/promises";
import path from "node:path";
import {
  canonicalPrintJSON,
  printJobManifestSchema,
  printerCompatible,
  selectPrintTray,
  type PrintJobManifest,
  type JobStatus,
  type PrintPrinter,
} from "@workspace/api-zod/go-print";
export type SpoolReceipt = {
  spool_id: string;
  state: "enqueued" | "processing" | "completed" | "error" | "uncertain";
  code?: string;
};
export interface QueueAdapter {
  readonly mode: "windows" | "simulated";
  capabilities(): Promise<PrintPrinter[]>;
  validate(job: PrintJobManifest): Promise<void>;
  submit(job: PrintJobManifest, bytes: Buffer): Promise<SpoolReceipt>;
  status(job: PrintJobManifest, spoolId: string): Promise<SpoolReceipt>;
}
export type JournalRecord = {
  manifest_hash: string;
  phase: "started" | "receipt" | "terminal";
  spool_id?: string;
  state: JobStatus;
  code?: string;
};
export interface DispatchJournal {
  claim(
    job: string,
    hash: string,
  ): Promise<{ fresh: boolean; record: JournalRecord }>;
  save(job: string, record: JournalRecord): Promise<void>;
  remember?(envelope: JobEnvelope): Promise<void>;
  pending?(): Promise<JobEnvelope[]>;
  forget?(id: string): Promise<void>;
}
export type JobEnvelope = {
  manifest: PrintJobManifest;
  manifest_hash: string;
  lease_token: string;
};
export class FileDispatchJournal implements DispatchJournal {
  constructor(readonly directory: string) {}
  private file(id: string) {
    if (!/^[a-f0-9-]{36}$/i.test(id)) throw Error("INVALID_JOB_ID");
    return path.join(this.directory, id + ".json");
  }
  async claim(id: string, hash: string) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const record: JournalRecord = {
      manifest_hash: hash,
      phase: "started",
      state: "uncertain",
    };
    try {
      const file = await open(this.file(id), "wx", 0o600);
      try {
        await file.writeFile(JSON.stringify(record));
        await file.sync();
      } finally {
        await file.close();
      }
      return { fresh: true, record };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const previous = JSON.parse(
        await readFile(this.file(id), "utf8"),
      ) as JournalRecord;
      if (previous.manifest_hash !== hash) throw Error("JOB_PAYLOAD_CHANGED");
      return { fresh: false, record: previous };
    }
  }
  async save(id: string, record: JournalRecord) {
    const target = this.file(id),
      temporary = target + ".tmp";
    const file = await open(temporary, "w", 0o600);
    try {
      await file.writeFile(JSON.stringify(record));
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporary, target);
  }
  async remember(envelope: JobEnvelope) {
    const job = printJobManifestSchema.parse(envelope.manifest);
    if (
      manifestDigest(envelope.manifest) !== envelope.manifest_hash ||
      !/^[A-Za-z0-9_-]{43}$/.test(envelope.lease_token)
    )
      throw Error("INVALID_JOB_ENVELOPE");
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const target = this.file(job.job_id) + ".delivery";
    try {
      const file = await open(target, "wx", 0o600);
      try {
        await file.writeFile(JSON.stringify(envelope));
        await file.sync();
      } finally {
        await file.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const previous = JSON.parse(
        await readFile(target, "utf8"),
      ) as JobEnvelope;
      if (
        previous.manifest_hash !== envelope.manifest_hash ||
        previous.lease_token !== envelope.lease_token
      )
        throw Error("JOB_PAYLOAD_CHANGED");
    }
  }
  async pending() {
    let files: string[];
    try {
      files = await readdir(this.directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    const output: JobEnvelope[] = [];
    for (const file of files
      .filter((f) => /^[a-f\d-]{36}\.json\.delivery$/i.test(f))
      .sort()
      .slice(0, 100)) {
      const value = JSON.parse(
        await readFile(path.join(this.directory, file), "utf8"),
      ) as JobEnvelope;
      const job = printJobManifestSchema.parse(value.manifest);
      if (
        file !== path.basename(this.file(job.job_id)) + ".delivery" ||
        manifestDigest(value.manifest) !== value.manifest_hash
      )
        throw Error("JOB_PAYLOAD_CHANGED");
      output.push(value);
    }
    return output;
  }
  async forget(id: string) {
    await unlink(this.file(id) + ".delivery").catch((error) => {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    });
  }
}
export function manifestDigest(value: unknown) {
  return createHash("sha256").update(canonicalPrintJSON(value)).digest("hex");
}
export class LocalPrintAgent {
  private readonly active = new Map<
    string,
    { hash: string; promise: Promise<SpoolReceipt> }
  >();
  constructor(
    readonly business: string,
    readonly id: string,
    readonly adapter: QueueAdapter,
    readonly journal: DispatchJournal,
    readonly physicalAuthorised = false,
  ) {}
  async execute(
    input: unknown,
    expectedHash: string,
    load: () => Promise<Buffer>,
  ): Promise<SpoolReceipt> {
    const id = printJobManifestSchema.parse(input).job_id,
      prior = this.active.get(id);
    if (prior) {
      if (prior.hash !== expectedHash) throw Error("JOB_PAYLOAD_CHANGED");
      return prior.promise;
    }
    const promise = this.executeNew(input, expectedHash, load);
    this.active.set(id, { hash: expectedHash, promise });
    try {
      return await promise;
    } finally {
      this.active.delete(id);
    }
  }
  private async executeNew(
    input: unknown,
    expectedHash: string,
    load: () => Promise<Buffer>,
  ): Promise<SpoolReceipt> {
    if (manifestDigest(input) !== expectedHash)
      throw Error("MANIFEST_HASH_MISMATCH");
    const job = printJobManifestSchema.parse(input);
    if (
      job.business_id !== this.business ||
      job.agent_id !== this.id ||
      job.mode !== this.adapter.mode
    )
      throw Error("AGENT_SCOPE_MISMATCH");
    if (
      job.mode === "windows" &&
      (!this.physicalAuthorised || job.authorization !== "validated")
    )
      throw Error("PHYSICAL_PRINTING_NOT_AUTHORISED");
    const state = await this.journal.claim(job.job_id, expectedHash);
    if (!state.fresh) {
      if (!state.record.spool_id)
        return {
          spool_id: "",
          state: "uncertain",
          code: "SUBMISSION_OUTCOME_UNKNOWN",
        };
      if (state.record.phase === "terminal")
        return {
          spool_id: state.record.spool_id,
          state: state.record.state as SpoolReceipt["state"],
          code: state.record.code,
        };
      // Recover by observing the same spool job. NEVER resubmit on retry or restart.
      return this.adapter.status(job, state.record.spool_id);
    }
    let bytes: Buffer | undefined;
    try {
      if (Date.parse(job.expires_at) <= Date.now())
        throw Error("DOCUMENT_EXPIRED");
      await this.adapter.validate(job);
      bytes = await load();
      if (
        bytes.length !== job.size_bytes ||
        createHash("sha256").update(bytes).digest("hex") !== job.sha256
      )
        throw Error("STORED_FILE_HASH_MISMATCH");
      const receipt = await this.adapter.submit(job, bytes);
      if (!receipt.spool_id || receipt.state !== "enqueued")
        throw Error("SPOOL_RECEIPT_REQUIRED");
      await this.journal.save(job.job_id, {
        manifest_hash: expectedHash,
        phase: "receipt",
        state: "enqueued",
        spool_id: receipt.spool_id,
      });
      return receipt;
    } catch (error) {
      // Once submit may have begun its result is uncertain; automatically retrying could print twice.
      await this.journal.save(job.job_id, {
        manifest_hash: expectedHash,
        phase: "terminal",
        state: "uncertain",
        code: "SUBMISSION_OUTCOME_UNKNOWN",
      });
      throw error;
    } finally {
      bytes?.fill(0);
    }
  }
  async observe(input: unknown, hash: string, spoolId: string) {
    const job = printJobManifestSchema.parse(input);
    if (
      job.business_id !== this.business ||
      job.agent_id !== this.id ||
      manifestDigest(input) !== hash
    )
      throw Error("AGENT_SCOPE_MISMATCH");
    const receipt = await this.adapter.status(job, spoolId);
    await this.journal.save(job.job_id, {
      manifest_hash: hash,
      phase: ["completed", "error", "uncertain"].includes(receipt.state)
        ? "terminal"
        : "receipt",
      state: receipt.state,
      spool_id: spoolId,
      code: receipt.code,
    });
    return receipt;
  }
}
export class SimulatedQueueAdapter implements QueueAdapter {
  readonly mode = "simulated" as const;
  readonly submissions = new Map<
    string,
    { job: PrintJobManifest; state: SpoolReceipt["state"] }
  >();
  constructor(readonly printers: PrintPrinter[]) {}
  async capabilities() {
    return this.printers;
  }
  async validate(job: PrintJobManifest) {
    const printer = this.printers.find(
      (printer) => printer.id === job.printer_id && printer.queue === job.queue,
    );
    if (
      !printer ||
      !printerCompatible(printer, {
        document_id: job.document_id,
        print_option_id: job.document_id,
        options: job.options,
        page_count: job.page_count,
        copies: job.copies,
        product_ids: [],
      })
    )
      throw Error("PRINTER_INCOMPATIBLE");
    if(job.tray_id && selectPrintTray(printer,job.options)?.driver_id!==job.tray_id) throw Error("TRAY_STOCK_UNCONFIRMED");
  }
  async submit(job: PrintJobManifest, _bytes: Buffer) {
    await this.validate(job);
    if (this.submissions.has(job.job_id))
      throw Error("DUPLICATE_SPOOL_SUBMISSION");
    this.submissions.set(job.job_id, {
      job: JSON.parse(JSON.stringify(job)),
      state: "enqueued",
    });
    return { spool_id: "SIM-" + job.job_id, state: "enqueued" as const };
  }
  async status(job: PrintJobManifest, spoolId: string) {
    const current = this.submissions.get(job.job_id);
    if (!current || spoolId !== "SIM-" + job.job_id)
      return {
        spool_id: spoolId,
        state: "uncertain" as const,
        code: "SIMULATED_QUEUE_LOST",
      };
    return { spool_id: spoolId, state: current.state };
  }
  advance(jobId: string, state: "processing" | "completed" | "error") {
    const current = this.submissions.get(jobId);
    if (!current) throw Error("UNKNOWN_SIMULATED_JOB");
    current.state = state;
  }
}
export function safeAgentOrigin(input: string, simulated: boolean) {
  const url = new URL(input);
  if (url.username || url.password || url.search || url.hash)
    throw Error("INVALID_AGENT_ORIGIN");
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (
    url.protocol !== "https:" &&
    !(simulated && local && url.protocol === "http:")
  )
    throw Error("AGENT_REQUIRES_HTTPS");
  return url.origin;
}
export async function pollAgentOnce(
  config: { origin: string; business: string; id: string; token: string },
  agent: LocalPrintAgent,
) {
  if (config.business !== agent.business || config.id !== agent.id)
    throw Error("AGENT_SCOPE_MISMATCH");
  const origin = safeAgentOrigin(
    config.origin,
    agent.adapter.mode === "simulated",
  );
  const prefix =
    origin +
    "/api/go-print/businesses/" +
    config.business +
    "/agents/" +
    config.id;
  const headers = { "x-go-print-agent-token": config.token };
  const saved = (await agent.journal.pending?.())?.[0];
  const response = saved
    ? null
    : await fetch(prefix + "/next", {
        method: "POST",
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
  if (response && !response.ok) throw Error("AGENT_AUTH_OR_NETWORK_ERROR");
  const value = saved ?? ((await response!.json()) as JobEnvelope | null);
  if (!value) return null;
  if (
    value.manifest.business_id !== agent.business ||
    value.manifest.agent_id !== agent.id
  )
    throw Error("AGENT_SCOPE_MISMATCH");
  await agent.journal.remember?.(value);
  const report = async (receipt: SpoolReceipt) => {
    const response = await fetch(prefix + "/report", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        job_id: value.manifest.job_id,
        lease_token: value.lease_token,
        state: receipt.state,
        spool_id: receipt.spool_id || null,
        code: receipt.code ?? null,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error("AGENT_REPORT_FAILED");
    if (["completed", "error", "uncertain"].includes(receipt.state))
      await agent.journal.forget?.(value.manifest.job_id);
  };
  try {
    const receipt = await agent.execute(
      value.manifest,
      value.manifest_hash,
      async () => {
        const response = await fetch(
          prefix + "/jobs/" + value.manifest.job_id + "/document",
          {
            headers: { ...headers, "x-go-print-lease": value.lease_token },
            redirect: "error",
            signal: AbortSignal.timeout(20000),
          },
        );
        if (!response.ok) throw Error("DOCUMENT_NOT_AUTHORISED");
        if (!response.body) throw Error("DOCUMENT_EMPTY");
        const chunks: Uint8Array[] = [];
        let count = 0;
        for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
          count += chunk.length;
          if (count > value.manifest.size_bytes)
            throw Error("STORED_FILE_SIZE_MISMATCH");
          chunks.push(chunk);
        }
        return Buffer.concat(chunks);
      },
    );
    await report(receipt);
    return { ...value, receipt, report };
  } catch (error) {
    throw error;
  }
}

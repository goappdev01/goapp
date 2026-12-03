import { spawn } from "node:child_process";
import { writeFile, mkdir, rm, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  PrintJobManifest,
  PrintPrinter,
} from "@workspace/api-zod/go-print";
import {
  canonicalPrintJSON,
  printDeviceSettingsJSON,
  printerCompatible,
  inventorySchema,
  deviceSupportsProfile,
  selectPrintTray,
  type PrinterProfile,
} from "@workspace/api-zod/go-print";
import { createHash } from "node:crypto";
import type { QueueAdapter, SpoolReceipt } from "./agent";
export interface TrustedDocumentRenderer {
  readonly exactPaperLayout?:boolean;
  render(
    bytes: Buffer,
    mime: string,
    directory: string,
    job?:PrintJobManifest,
  ): Promise<{ xps_path: string;paper_result?:{plan_hash:string;width_mm:number;height_mm:number}; cleanup(): Promise<void> }>;
}
export type WindowsTransport = (
  operation: string,
  payload: unknown,
) => Promise<any>;
export class PowerShellPrinterTransport {
  constructor(
    readonly script = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "windows-bridge.ps1",
    ),
  ) {}
  async run(operation: string, payload: unknown) {
    if (process.platform !== "win32") throw Error("WINDOWS_REQUIRED");
    return new Promise<any>((resolve, reject) => {
      const child = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Sta", "-File", this.script],
        { windowsHide: true, shell: false, stdio: ["pipe", "pipe", "pipe"] },
      );
      let stdout = "",
        stderr = "";
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      const timer = setTimeout(() => {
        child.kill();
        reject(Error("WINDOWS_QUEUE_TIMEOUT"));
      }, 30000);
      child.stdout.on("data", (chunk) => {
        stdout += String(chunk);
        if (stdout.length > 1048576) {
          child.kill();
          reject(Error("WINDOWS_RESPONSE_TOO_LARGE"));
        }
      });
      child.stderr.on("data", (chunk) => {
        stderr = (stderr + String(chunk)).slice(-1000);
      });
      child.on("error", reject);
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code !== 0) {
          reject(
            Error(
              /^[A-Z_]+$/.test(stderr.trim())
                ? stderr.trim()
                : "WINDOWS_QUEUE_ERROR",
            ),
          );
          return;
        }
        try {
          resolve(JSON.parse(stdout));
        } catch {
          reject(Error("INVALID_WINDOWS_RESPONSE"));
        }
      });
      child.stdin.end(JSON.stringify({ operation, payload }));
    });
  }
}
export class WindowsQueueAdapter implements QueueAdapter {
  readonly mode = "windows" as const;
  constructor(
    readonly printers: PrintPrinter[],
    readonly directory: string,
    readonly transport: WindowsTransport,
    readonly renderer: TrustedDocumentRenderer | undefined,
    readonly physicalAuthorised = false,
    readonly mediaMappings: Record<
      string,
      { paper_type: string; driver_media_type: string }[]
    > = {},
  ) {}
  async discover() {
    return inventorySchema.parse({
      devices: await this.transport("discover", {}),
    }).devices;
  }
  ticketParameters(printer: PrintPrinter, options: PrinterProfile) {
    const mapping = printer.media_mappings?.find(
      (m) => m.paper_type === options.paper_type,
    );
    const legacy = this.mediaMappings[printer.id]?.find(
      (m) => m.paper_type === options.paper_type,
    );
    if (!mapping && !legacy) throw Error("PAPER_DRIVER_MAPPING_REQUIRED");
    const format = printer.formats?.find((f) => f.name === options.paper_size);
    if (printer.formats && !format) throw Error("SIZE_DRIVER_MAPPING_REQUIRED");
    if (options.grammage !== null) throw Error("GRAMMAGE_DRIVER_UNCONFIRMED");
    return {
      driver_media_type: mapping?.driver_id ?? legacy!.driver_media_type,
      ...(format ? { driver_size: format } : {}),
    };
  }
  async preflight(
    printer: PrintPrinter,
    options: PrinterProfile,
    copies: number,
    trayId?: string | null,
    paperResult?:PrintJobManifest['paper_result'],
  ) {
    if (copies < printer.min_copies || copies > printer.max_copies)
      throw Error("COPY_LIMIT_EXCEEDED");
    const tray = selectPrintTray(printer, options);
    if (printer.trays?.length && (!tray || tray.driver_id !== trayId))
      throw Error("TRAY_STOCK_UNCONFIRMED");
    const result = await this.transport("validate", {
      job: {
        queue: printer.queue,
        options,
        copies,
        ...(trayId ? { tray_id: trayId } : {}),
        ...(paperResult?{paper_result:paperResult}:{}),
      },
      ...this.ticketParameters(printer, options),
    });
    if (result.compatible !== true) throw Error("PRINTER_DRIVER_REJECTED");
    return result;
  }
  async capabilities() {
    const queues = await this.discover();
    const confirmed: PrintPrinter[] = [];
    for (const printer of this.printers) {
      if (!queues.some((q) => q.queue === printer.queue)) continue;
      const profiles = [];
      for (const profile of printer.profiles) {
        try {
          const device = queues.find((q) => q.queue === printer.queue)!;
          if (!deviceSupportsProfile(device, profile, printer)) continue;
          const result = await this.preflight(
            printer,
            profile,
            printer.min_copies,
            selectPrintTray(printer, profile)?.driver_id,
          );
          if (result.compatible === true) profiles.push(profile);
        } catch {}
      }
      confirmed.push({ ...printer, profiles, capability_source: "driver" });
    }
    return confirmed;
  }
  private printer(job: PrintJobManifest) {
    const printer = this.printers.find(
      (printer) =>
        printer.id === job.printer_id &&
        printer.queue === job.queue &&
        printer.enabled &&
        printer.agent_id === job.agent_id &&
        printer.mode === "windows",
    );
    if (!printer) throw Error("PRINTER_NOT_ASSOCIATED");
    return printer;
  }
  async validate(job: PrintJobManifest) {
    const printer = this.printer(job);
    if(!printerCompatible(printer,{document_id:job.document_id,print_option_id:job.document_id,options:job.options,page_count:job.page_count,copies:job.copies,product_ids:[]})) throw Error("PRINTER_INCOMPATIBLE");
    if (
      job.device_configuration_hash &&
      createHash("sha256")
        .update(printDeviceSettingsJSON(printer))
        .digest("hex") !== job.device_configuration_hash
    )
      throw Error("PRINTER_CONFIGURATION_CHANGED");
    if (!this.physicalAuthorised || job.authorization !== "validated")
      throw Error("PHYSICAL_PRINTING_NOT_AUTHORISED");
    if(!job.artifact||job.artifact.format!=="raster_pdf_v1"||job.mime_type!=="application/pdf")throw Error("NORMALIZED_DOCUMENT_REQUIRED");
    if(job.paper_result&&!this.renderer?.exactPaperLayout)throw Error('EXACT_PAPER_RENDERER_REQUIRED');
    await this.preflight(printer, job.options, job.copies, job.tray_id,job.paper_result);
  }
  async submit(job: PrintJobManifest, bytes: Buffer): Promise<SpoolReceipt> {
    await this.validate(job);
    if(bytes.length!==job.size_bytes||createHash("sha256").update(bytes).digest("hex")!==job.sha256)throw Error("STORED_FILE_HASH_MISMATCH");
    if (!this.renderer) throw Error("TRUSTED_RENDERER_NOT_CONFIGURED");
    const directory = path.resolve(this.directory, job.job_id);
    if (!directory.startsWith(path.resolve(this.directory) + path.sep))
      throw Error("INVALID_LOCAL_JOB_PATH");
    await mkdir(directory, { recursive: true, mode: 0o700 });
    let rendered:
      Awaited<ReturnType<TrustedDocumentRenderer["render"]>> | undefined;
    try {
      rendered = await this.renderer.render(bytes, job.mime_type, directory,job);
      if(job.paper_result&&(!rendered.paper_result||rendered.paper_result.plan_hash!==job.paper_result.plan_hash||Math.abs(rendered.paper_result.width_mm-job.paper_result.width_mm)>.05||Math.abs(rendered.paper_result.height_mm-job.paper_result.height_mm)>.05))throw Error('PRINT_RESULT_CHANGED');
      const xps = path.resolve(rendered.xps_path);
      if (
        !xps.startsWith(directory + path.sep) ||
        path.extname(xps).toLowerCase() !== ".xps"
      )
        throw Error("INVALID_RENDERED_DOCUMENT");
      const result = await this.transport("spool", {
        job,
        xps_path: xps,
        ...this.ticketParameters(this.printer(job), job.options),
        physical_authorised: this.physicalAuthorised,
      });
      if (!Number.isInteger(result.spool_id) || result.spool_id < 1)
        throw Error("SPOOL_RECEIPT_REQUIRED");
      return { spool_id: String(result.spool_id), state: "enqueued" };
    } finally {
      try {
        await rendered?.cleanup();
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    }
  }
  async status(job: PrintJobManifest, spoolId: string): Promise<SpoolReceipt> {
    this.printer(job);
    if (!/^[1-9][0-9]*$/.test(spoolId)) throw Error("INVALID_SPOOL_ID");
    const result = await this.transport("status", {
      queue: job.queue,
      spool_id: Number(spoolId),
    });
    if (result.state === "missing")
      return {
        spool_id: spoolId,
        state: "uncertain",
        code: "WINDOWS_JOB_NOT_OBSERVABLE",
      };
    if (
      !["enqueued", "processing", "completed", "error"].includes(result.state)
    )
      throw Error("INVALID_WINDOWS_RESPONSE");
    return {
      spool_id: spoolId,
      state: result.state,
      code: result.state === "error" ? "WINDOWS_QUEUE_ERROR" : undefined,
    };
  }
}

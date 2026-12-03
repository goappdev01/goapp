import { createHash } from "node:crypto";
import {
  canonicalPrintJSON,
  printDeviceSettingsJSON,
  printerSchema,
  type PrintPrinter,
} from "@workspace/api-zod/go-print";
import { safeAgentOrigin } from "./agent";
import type { WindowsQueueAdapter } from "./windows";

// Outbound-only control channel. It never fetches documents or sends a physical job.
export async function syncWindowsSetup(
  config: { origin: string; business: string; id: string; token: string },
  adapter: WindowsQueueAdapter,
) {
  // Loopback HTTP is accepted only for this control-only channel (no documents or physical jobs).
  safeAgentOrigin(config.origin, true);
  const base =
    config.origin +
    `/api/go-print/businesses/${config.business}/agents/${config.id}`;
  async function api(part: string, payload?: unknown) {
    const response = await fetch(base + part, {
      method: payload === undefined ? "GET" : "POST",
      headers: {
        "x-go-print-agent-token": config.token,
        "Content-Type": "application/json",
      },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw Error("AGENT_SETUP_REJECTED");
    return response.json();
  }
  await api("/inventory", { devices: await adapter.discover() });
  const settings = await api("/configuration");
  const printers = printerSchema.array().parse(settings.printers);
  adapter.printers.splice(0, adapter.printers.length, ...printers);
  const confirmed = await adapter.capabilities();
  // Do not churn the commercial version when a repeated report is identical.
  const changed = confirmed.filter((p) => {
    const prior = printers.find((v) => v.id === p.id)!;
    return (
      prior.capability_source !== "driver" ||
      canonicalPrintJSON(prior.profiles) !== canonicalPrintJSON(p.profiles)
    );
  });
  if (changed.length) await api("/capabilities", { printers: changed });
  for (const check of settings.checks ?? []) {
    const p: PrintPrinter | undefined = printers.find(
      (p) => p.id === check.printer_id,
    );
    let state = "passed",
      code = "DRIVER_TICKET_VALIDATED_NO_PHYSICAL_PRINT";
    try {
      if (
        !p ||
        createHash("sha256")
          .update(printDeviceSettingsJSON(p))
          .digest("hex") !== check.settings.configuration_hash
      )
        throw Error("PRINTER_CONFIGURATION_CHANGED");
      await adapter.preflight(
        p,
        check.settings.options,
        check.settings.copies,
        check.settings.tray_id,
      );
    } catch (error) {
      state = "blocked";
      const message =
        error instanceof Error ? error.message : "DRIVER_UNAVAILABLE";
      code = /^[A-Z_]+$/.test(message) ? message : "DRIVER_UNAVAILABLE";
    }
    await api("/check", {
      id: check.id,
      state,
      code,
      configuration_hash: check.settings.configuration_hash,
    });
  }
  return { detected: true, physical_printing: false };
}

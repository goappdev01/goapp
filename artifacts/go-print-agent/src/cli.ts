import { readFile } from "node:fs/promises";
import path from "node:path";
import { printIdSchema, printerSchema } from "@workspace/api-zod/go-print";
import {
  LocalPrintAgent,
  FileDispatchJournal,
  SimulatedQueueAdapter,
  pollAgentOnce,
  safeAgentOrigin,
} from "./agent";
import { PowerShellPrinterTransport, WindowsQueueAdapter } from "./windows";
import { syncWindowsSetup } from "./setup";
import { runInstalledDesktop } from "./desktop";
const args = process.argv.slice(2);
if(args.length===1&&args[0]==="--installed"){
  try{await runInstalledDesktop();}catch(error){const code=error instanceof Error&&/^[A-Z_]+$/.test(error.message)?error.message:"DESKTOP_AGENT_ERROR";process.stderr.write(code);process.exitCode=1;}
}else if (args.includes("--discover")) {
  const transport = new PowerShellPrinterTransport(
    path.join(import.meta.dirname, "windows-bridge.ps1"),
  );
  console.log(JSON.stringify(await transport.run("discover", {}), null, 2));
} else {
  const at = args.indexOf("--config");
  if (at < 0 || !args[at + 1])
    throw Error("Use --discover (read only) or --config <private JSON file>.");
  const config = JSON.parse(await readFile(path.resolve(args[at + 1]), "utf8"));
  printIdSchema.parse(config.business);
  printIdSchema.parse(config.id);
  if (
    typeof config.token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(config.token)
  )
    throw Error("INVALID_AGENT_TOKEN");
  if (config.mode === "windows") {
    safeAgentOrigin(config.origin, true);
    const transport = new PowerShellPrinterTransport(
      path.join(import.meta.dirname, "windows-bridge.ps1"),
    );
    const adapter = new WindowsQueueAdapter(
      [],
      path.resolve(config.journal_directory ?? ".go-print-journal"),
      (op, payload) => transport.run(op, payload),
      undefined,
      false,
    );
    console.log(
      "Windows discovery and ticket checks only. Physical printing is blocked.",
    );
    do {
      try {
        await syncWindowsSetup(config, adapter);
      } catch {
        console.warn(
          "Windows setup unavailable; check driver and business pairing.",
        );
      }
      if (args.includes("--once")) break;
      await new Promise((r) => setTimeout(r, 10000));
    } while (true);
    process.exit(0);
  }
  if (config.mode !== "simulated") throw Error("INVALID_AGENT_MODE");
  safeAgentOrigin(config.origin, true);
  const printers = printerSchema.array().parse(config.printers);
  const adapter = new SimulatedQueueAdapter(printers),
    agent = new LocalPrintAgent(
      config.business,
      config.id,
      adapter,
      new FileDispatchJournal(path.resolve(config.journal_directory)),
    );
  const capabilities = await fetch(
    config.origin +
      `/api/go-print/businesses/${config.business}/agents/${config.id}/capabilities`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-go-print-agent-token": config.token,
      },
      body: JSON.stringify({ printers: await adapter.capabilities() }),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!capabilities.ok) throw Error("AGENT_CAPABILITIES_REJECTED");
  let stopped = false;
  process.on("SIGINT", () => {
    stopped = true;
  });
  process.on("SIGTERM", () => {
    stopped = true;
  });
  while (!stopped) {
    try {
      const work = await pollAgentOnce(config, agent);
      if (work) {
        // This is explicitly a simulated queue, never Windows or a security scanner.
        adapter.advance(work.manifest.job_id, "processing");
        await work.report(
          await agent.observe(
            work.manifest,
            work.manifest_hash,
            work.receipt.spool_id,
          ),
        );
        adapter.advance(work.manifest.job_id, "completed");
        await work.report(
          await agent.observe(
            work.manifest,
            work.manifest_hash,
            work.receipt.spool_id,
          ),
        );
      }
    } catch {
      console.warn(
        "[GO Print agent] Check local job state; no automatic resubmission.",
      );
    }
    if (args.includes("--once")) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

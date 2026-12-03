// Portable, read-only pilot launcher. Reuses the existing compiled Windows agent.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const action = process.argv[2];
const noPause = process.argv.includes("--no-pause");
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const windowsPowerShell = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32/WindowsPowerShell/v1.0");

async function verifyPackage() {
  const manifest = JSON.parse(await readFile(path.join(root, "MANIFIESTO.json"), "utf8"));
  for (const item of manifest.files) {
    const file = path.resolve(root, item.path);
    if (!file.startsWith(root + path.sep)) throw Error("Ruta de paquete no válida.");
    const hash = createHash("sha256").update(await readFile(file)).digest("hex");
    if (hash !== item.sha256) throw Error("El paquete está incompleto o ha cambiado. Copia de nuevo la carpeta original.");
  }
  return manifest;
}

function run(executable, args, input) {
  return new Promise((resolve, reject) => {
    // PowerShell 7 may export an incompatible module path. Only this child process
    // uses Windows PowerShell's own modules; no machine/user settings are changed.
    const child = spawn(executable, args, { windowsHide: true, shell: false, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, PSModulePath: path.join(windowsPowerShell, "Modules") } });
    let stdout = "", stderr = "", total = 0;
    const timeout = setTimeout(() => { child.kill(); reject(Error("La consulta agotó el tiempo disponible; no se ha enviado ninguna impresión.")); }, 45000);
    child.on("error", reject);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", data => { total += Buffer.byteLength(data); if (total > 2097152) { child.kill(); reject(Error("Respuesta de diagnóstico demasiado grande.")); } else stdout += data; });
    child.stderr.on("data", data => { stderr = (stderr + data).slice(-3000); });
    child.on("close", code => { clearTimeout(timeout); resolve({ code, stdout, stderr }); });
    child.stdin.on("error", () => {});
    child.stdin.end(input ?? "");
  });
}

async function save(name, data) {
  const directory = path.join(root, "resultados");
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, name), JSON.stringify(data, null, 2), "utf8");
  console.log("Informe guardado en resultados/" + name);
}

async function discover() {
  const result = await run(process.execPath, [path.join(root, "app", "agent.mjs"), "--discover"]);
  if (result.code !== 0) {
    throw Error("Windows no permitió consultar las colas. Comprueba la política de scripts, los controladores y la Cola de impresión. No cambies políticas ni reinicies servicios automáticamente. Consulta LEEME-PRIMERO.txt.");
  }
  const devices = JSON.parse(result.stdout);
  if (!Array.isArray(devices)) throw Error("El agente no devolvió un inventario válido.");
  await save("impresoras.json", { timestamp: new Date().toISOString(), mode: "diagnostics-only", physical_printing: false, devices });
  console.log("\nImpresoras detectadas: " + devices.length);
  for (const device of devices) {
    console.log("\n" + device.queue + "\n  Modelo: " + (device.model || "No informado") + "\n  Conexión: " + (device.connection || "No informada") + "\n  Estado del controlador: " + (device.status || "No informado"));
    console.log("  Formatos: " + device.formats.length + "; bandejas comunicadas: " + device.bins.length + (device.error ? "; capacidades pendientes" : ""));
  }
  console.log("\nUna cola detectada no demuestra conexión física ni papel cargado. No se ha asociado ni impreso nada.");
}

async function status(manifest) {
  const result = await run(path.join(windowsPowerShell, "powershell.exe"), ["-NoLogo", "-NoProfile", "-NonInteractive", "-Sta", "-Command", "$ErrorActionPreference='Stop'; $policies=@(Get-ExecutionPolicy -List | ForEach-Object { @{scope=$_.Scope.ToString();policy=$_.ExecutionPolicy.ToString()} }); $framework=$false; try { Add-Type -AssemblyName System.Printing; Add-Type -AssemblyName ReachFramework; $framework=$true } catch {}; $spooler=Get-Service -Name Spooler -ErrorAction SilentlyContinue; @{powershell=$PSVersionTable.PSVersion.ToString();framework_available=$framework;spooler_state=$(if($spooler){$spooler.Status.ToString()}else{'Unknown'});policies=$policies} | ConvertTo-Json -Depth 5 -Compress"]);
  const windows = result.code === 0 ? JSON.parse(result.stdout) : { diagnostic_available: false };
  await save("estado.json", { timestamp: new Date().toISOString(), mode: manifest.mode, runtime: process.version, platform: process.platform, architecture: process.arch, integrity: "matches-manifest", physical_printing: false, document_delivery: false, backend_pairing: "not-configured", windows });
  console.log("\nPaquete íntegro. Node " + process.version + " · " + process.arch);
  console.log("Impresión física: BLOQUEADA. Recepción de documentos: BLOQUEADA.");
  console.log("No hay servicio instalado, puertos abiertos ni asociación a una empresa.");
  if (windows.spooler_state) console.log("Cola de impresión de Windows: " + windows.spooler_state + " (solo consulta).");
  if (!windows.framework_available) console.log("No se pudo cargar System.Printing/ReachFramework; revisar Windows antes de detectar capacidades.");
}

async function readHealth(origin, pathname) {
  const response = await fetch(origin + pathname, { redirect: "error", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) { await response.body?.cancel(); return null; }
  const reader = response.body.getReader();
  const parts = []; let size = 0;
  try { for (;;) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > 65536) throw Error("Respuesta de estado demasiado grande."); parts.push(part.value); } }
  finally { await reader.cancel().catch(() => {}); }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}

async function connection() {
  console.log("Esta prueba solo consulta el estado público. No inicia sesión ni asocia este ordenador.");
  const input = await terminal.question("Dirección autorizada de GO (vacío para cancelar; no pegues enlaces privados ni claves): ");
  if (!input.trim()) return;
  const url = new URL(input.trim());
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || !/^\/(?:imprimir\/[a-z0-9-]+(?:\/panel)?\/?)?$/.test(url.pathname)) throw Error("Usa solo la dirección pública del servicio o su raíz, sin credenciales ni enlaces de pedidos.");
  let kind = null;
  try { const health = await readHealth(url.origin, "/__demo/pilot-health"); if (health?.mode === "local-simulation" && health.physical_printing === false) kind = "demo-local-simulation"; } catch {}
  if (!kind) { try { const health = await readHealth(url.origin, "/api/healthz"); if (health?.status === "ok") kind = "api-health"; } catch {} }
  await save("conexion.json", { timestamp: new Date().toISOString(), origin: url.origin, reachable_health: Boolean(kind), kind, authenticated: false, paired: false, physical_printing: false });
  if (!kind) throw Error("No se pudo verificar GO en esa dirección. Puede faltar red autorizada, DNS, HTTPS o una API accesible. No se ha cambiado la red.");
  console.log("\nGO responde por HTTP. Esta comprobación NO valida credenciales, permisos ni asociación del agente.");
  if (url.protocol === "http:") console.log("El canal de configuración remoto del agente necesita HTTPS; esta prueba no lo habilita.");
}

try {
  console.log("GO IMPRIMIR · DIAGNÓSTICO · SIN IMPRESIÓN\n");
  if (process.platform !== "win32" || process.arch !== "x64") throw Error("Este paquete requiere Windows x64.");
  if (!["discover", "status", "connection"].includes(action)) throw Error("Acción no admitida. Utiliza los tres accesos .cmd del paquete.");
  const manifest = await verifyPackage();
  if (action === "discover") await discover();
  if (action === "status") await status(manifest);
  if (action === "connection") await connection();
} catch (error) {
  console.error("\n" + (error instanceof TypeError ? "No se pudo completar la consulta. Comprueba la dirección y la red autorizada." : error.message));
  process.exitCode = 1;
} finally {
  if (!noPause && process.stdin.isTTY) await terminal.question("\nPulsa Enter para cerrar.");
  terminal.close();
}

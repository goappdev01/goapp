// Package only existing agent output plus hard read-only distribution guards.
import { readFile, writeFile, mkdir, copyFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const repository = path.resolve(import.meta.dirname, "../../..");
const outputName = process.argv[2] ?? "GO-Imprimir-Gregorio-Diagnostico-2026-10-19";
if (!/^GO-Imprimir-[a-zA-Z0-9-]+$/.test(outputName)) throw Error("Nombre de preparación no válido.");
const root = path.join(repository, ".cache", outputName);
const runtime = JSON.parse(await readFile(path.join(repository, ".cache/go-print-pilot-runtime/verified-runtime.json"), "utf8"));
await mkdir(root); // Never overwrite an existing preparation.
for (const directory of ["app", "runtime", "herramientas", "licencias", "resultados"]) await mkdir(path.join(root, directory));
const originalAgent = await readFile(path.join(import.meta.dirname, "../dist/agent.mjs"), "utf8");
const guard = 'if (process.argv.length !== 3 || process.argv[2] !== "--discover") { console.error("DIAGNOSTICO_SOLO_LECTURA: documentos, configuracion e impresion bloqueados."); process.exit(2); }\n';
await writeFile(path.join(root, "app/agent.mjs"), guard + originalAgent);
const bridge = await readFile(path.join(import.meta.dirname, "../dist/windows-bridge.ps1"), "utf8");
const anchor = " $request = [Console]::In.ReadToEnd() | ConvertFrom-Json";
if (bridge.split(anchor).length !== 2) throw Error("El puente cambió; revisar antes de empaquetar.");
await writeFile(path.join(root, "app/windows-bridge.ps1"), bridge.replace(anchor, anchor + "\n if ($request.operation -ne 'discover') {throw 'DIAGNOSTIC_ONLY'}"));
await copyFile(path.join(runtime.directory, "node.exe"), path.join(root, "runtime/node.exe"));
await copyFile(path.join(runtime.directory, "LICENSE"), path.join(root, "licencias/NODE-LICENSE.txt"));
await copyFile(path.join(repository, "node_modules/zod/LICENSE"), path.join(root, "licencias/ZOD-LICENSE.txt"));
await copyFile(path.join(import.meta.dirname, "pilot-diagnostics.mjs"), path.join(root, "herramientas/pilot-diagnostics.mjs"));
await copyFile(path.join(import.meta.dirname, "LEEME-PILOTO.txt"), path.join(root, "LEEME-PRIMERO.txt"));
await writeFile(path.join(root, "resultados/LEEME.txt"), "Los informes se crean al ejecutar las comprobaciones en el PC de la imprenta. No se envian automaticamente. No contiene informes del equipo de desarrollo.\r\n");
for (const [name, action] of [["1-ESTADO", "status"], ["2-DETECTAR-IMPRESORAS", "discover"], ["3-COMPROBAR-CONEXION-GO", "connection"]]) {
  await writeFile(path.join(root, name + ".cmd"), '@echo off\r\nsetlocal\r\n"%~dp0runtime\\node.exe" "%~dp0herramientas\\pilot-diagnostics.mjs" ' + action + '\r\nif errorlevel 1 pause\r\nendlocal\r\n', "ascii");
}
const files = [];
async function collect(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, item.name);
    if (item.isDirectory()) await collect(file);
    else files.push({ path: path.relative(root, file).split(path.sep).join("/"), sha256: createHash("sha256").update(await readFile(file)).digest("hex") });
  }
}
await collect(root);
const sourceHashes = {};
for (const file of ["dist/agent.mjs", "dist/windows-bridge.ps1"]) sourceHashes[file] = createHash("sha256").update(await readFile(path.join(import.meta.dirname, "..", file))).digest("hex");
await writeFile(path.join(root, "MANIFIESTO.json"), JSON.stringify({
  name: "GO Imprimir - Gregorio - diagnostico Windows", prepared: "2026-10-19", mode: "diagnostics-only", platform: "win32-x64",
  physical_printing: false, document_delivery: false, backend_pairing: false, credentials_included: false,
  agent: "Existing artifacts/go-print-agent CLI; distribution allows --discover only", source_sha256: sourceHashes,
  bridge: "Existing Windows bridge; distribution allows discover only", runtime: { version: runtime.version, source: runtime.source, archive_sha256: runtime.sha256, authenticode: runtime.signature },
  signature_note: "Node runtime has Authenticode signature. GO scripts are not publisher-signed; SHA-256 detects changes only.", files,
}, null, 2));
console.log(JSON.stringify({ directory: root, files: files.length, runtime: runtime.version, mode: "diagnostics-only" }));

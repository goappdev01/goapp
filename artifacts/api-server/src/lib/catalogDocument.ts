import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { CatalogImportError, extractCatalogText, type ImportedService } from "./catalogImport";
import { decodeCatalogBase64 } from "./catalogFileEncoding";
import { catalogPdfWords, catalogTsvWords, extractCatalogLayout } from "./catalogLayout";

const runFile = promisify(execFile);
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PAGES = 10;
let active = 0;

/** Rejoin OCR words by their physical row, including separate name/price columns. */
export function catalogTsvText(tsv: string): string {
  const words = tsv.split(/\r?\n/).slice(1).map(line => line.split("\t"))
    .filter(columns => columns[0] === "5" && columns.length >= 12 && columns.slice(11).join("\t").trim())
    .map(columns => ({ x: Number(columns[6]), y: Number(columns[7]), h: Number(columns[9]),
      text: columns.slice(11).join("\t").trim() }))
    .filter(word => Number.isFinite(word.x) && Number.isFinite(word.y) && word.h > 0);
  const lines: { y: number; h: number; words: typeof words }[] = [];
  for (const word of words.sort((a, b) => a.y - b.y || a.x - b.x)) {
    let row = lines.find(line => Math.abs((line.y + line.h / 2) - (word.y + word.h / 2)) <= Math.min(line.h, word.h) * 0.5);
    if (!row) { row = { y: word.y, h: word.h, words: [] }; lines.push(row); }
    row.words.push(word);
  }
  return lines.sort((a, b) => a.y - b.y).map(line => line.words.sort((a, b) => a.x - b.x).map(word => word.text).join(" ")).join("\n");
}

function imageDimensions(bytes: Buffer, mime: string): { width: number; height: number } | null {
  if (mime === "image/png" && bytes.length >= 24) return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (mime !== "image/jpeg") return null;
  for (let at = 2; at + 9 < bytes.length;) {
    if (bytes[at] !== 255) return null;
    const marker = bytes[at + 1];
    if (marker === 0xd9 || marker === 0xda) return null;
    const size = bytes.readUInt16BE(at + 2);
    if (size < 2 || at + 2 + size > bytes.length) return null;
    if ([0xc0, 0xc1, 0xc2, 0xc3].includes(marker))
      return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    at += size + 2;
  }
  return null;
}

async function run(command: string, args: string[], timeout = 12000): Promise<{ stdout: string }> {
  try { return await runFile(command, args, { timeout, maxBuffer: 2 * 1024 * 1024, windowsHide: true, encoding: "utf8" }); }
  catch(error) {
    const native=error as {code?:string|number;signal?:string;killed?:boolean;stderr?:string};
    const missing=native.code==="ENOENT", timed=native.killed===true||native.signal==="SIGTERM";
    const code=missing?"CATALOG_ENGINE_MISSING":timed?"CATALOG_ENGINE_TIMEOUT":native.code==="ERR_CHILD_PROCESS_STDIO_MAXBUFFER"?"CATALOG_ENGINE_OUTPUT_LIMIT":"CATALOG_ENGINE_FAILED";
    // Keep diagnostics, never the command arguments, private path, document text or stdout/stderr.
    console.warn("[catalog-engine]",{engine:command,code,nativeCode:native.code,signal:native.signal,
      languageError:/Failed loading language|Could not initialize tesseract/i.test(native.stderr??"")});
    throw new CatalogImportError(code,missing?"El lector de documentos no está instalado en el servidor."
      :timed?"El lector de documentos agotó su tiempo. Prueba una imagen más pequeña."
      :`El lector ${command} no pudo procesar el archivo. Revisa el formato o prueba otra captura.`);
  }
}

export function catalogDocumentBytes(source: "image" | "pdf", mime: string, encoded: string): Buffer {
  const bytes = decodeCatalogBase64(encoded,MAX_BYTES);
  if (!bytes)
    throw new CatalogImportError("CATALOG_FILE_INVALID", "El archivo no es válido o supera 5 MB.");
  const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const pdf = bytes.subarray(0, 5).toString("ascii") === "%PDF-";
  if (!bytes.length || bytes.length > MAX_BYTES || !(source === "pdf" && mime === "application/pdf" && pdf
    || source === "image" && (mime === "image/png" && png || mime === "image/jpeg" && jpeg)))
    throw new CatalogImportError("CATALOG_FILE_INVALID", "Adjunta un PDF, JPG o PNG de hasta 5 MB.");
  if (source === "image") {
    const dimensions = imageDimensions(bytes, mime);
    if (!dimensions || dimensions.width < 100 || dimensions.height < 100
      || dimensions.width > 6000 || dimensions.height > 6000
      || dimensions.width * dimensions.height > 20_000_000)
      throw new CatalogImportError("CATALOG_IMAGE_SIZE", "La fotografía debe tener una resolución moderada. Prueba otra imagen.");
  }
  return bytes;
}

export async function catalogDocumentCapabilities(): Promise<{ image: boolean; pdf: boolean }> {
  const image = await run("tesseract", ["--version"], 3000).then(() => true, () => false);
  const pdf = image && await Promise.all([run("pdfinfo", ["-v"], 3000), run("pdftotext", ["-v"], 3000), run("pdftoppm", ["-v"], 3000)])
    .then(() => true, () => false);
  return { image, pdf };
}

/** Explicit vision consent only. Render pixels to remove EXIF/GPS before the existing provider sees the selected page. */
export async function catalogVisionImage(mime: string, encoded: string): Promise<string> {
  const bytes=catalogDocumentBytes("image",mime,encoded);
  if(active>=2) throw new CatalogImportError("CATALOG_BUSY","Hay otra lectura en curso. Inténtalo en un momento.");
  active++;let directory:string|undefined;
  try {
    directory=await mkdtemp(join(tmpdir(),"go-catalog-"));
    const source=join(directory,mime==="image/png"?"source.png":"source.jpg"),output=join(directory,"selected.jpg");
    await writeFile(source,bytes,{mode:0o600});
    await run("ffmpeg",["-hide_banner","-loglevel","error","-nostdin","-i",source,"-vf","scale=w='min(2600,iw)':h='min(2600,ih)':force_original_aspect_ratio=decrease","-map_metadata","-1","-frames:v","1","-q:v","3",output],12000);
    const image=await readFile(output);
    if(image.length>MAX_BYTES) throw new CatalogImportError("CATALOG_FILE_INVALID","Divide la fotografía en páginas más pequeñas.");
    return `data:image/jpeg;base64,${image.toString("base64")}`;
  } finally { try { if(directory) await rm(directory,{recursive:true,force:true}); } finally { active--; } }
}

async function imageServices(path: string, timeout = 20000): Promise<ImportedService[]> {
  const deadline=Date.now()+timeout;
  const read=async(mode:string) => {
    // Automatic page segmentation preserves columns and coherent lines; sparse mode is a fallback.
    const {stdout}=await run("tesseract",[path,"stdout","-l","spa+eng","--psm",mode,"-c","tessedit_create_tsv=1"],Math.max(1,deadline-Date.now()));
    if(!/^level\tpage_num\t/m.test(stdout)) throw new CatalogImportError("CATALOG_ENGINE_FORMAT","El lector no devolvió el formato esperado. No se guardó nada.");
    const words=catalogTsvWords(stdout),rows=extractCatalogLayout(words);
    const priceTokens=words.filter(w=>/\d[,.]\d{2}(?:€|EUR)?$/.test(w.text)).length;
    return {rows,priceTokens};
  };
  const primary=await read("3");
  if(primary.rows.length>40 || primary.rows.length>=4 && primary.rows.length>=primary.priceTokens*.8 || deadline-Date.now()<2000) return primary.rows;
  try {const fallback=await read("11");return fallback.rows.length>primary.rows.length?fallback.rows:primary.rows;}
  catch(error) {if(primary.rows.length) return primary.rows;throw error;}
}

/** PDF pages use the same bounded vision input as photos. No text extraction or classic OCR. */
export async function catalogVisionPdf(mime:string, encoded:string):Promise<string[]> {
  const bytes=catalogDocumentBytes("pdf",mime,encoded);
  if(active>=2) throw new CatalogImportError("CATALOG_BUSY","Hay otra lectura en curso. Inténtalo en un momento.");
  active++;let directory:string|undefined;
  try {
    directory=await mkdtemp(join(tmpdir(),"go-catalog-"));
    const source=join(directory,"selected.pdf"),deadline=Date.now()+45000;
    await writeFile(source,bytes,{mode:0o600});
    const info=await run("pdfinfo",[source]);
    const pages=Number(info.stdout.match(/^Pages:\s*(\d+)/mi)?.[1]??0);
    // At most 3 * 3,000 image tokens + the existing text/output bounds stay below the same $0.05 call ceiling.
    if(!Number.isInteger(pages)||pages<1||pages>3) throw new CatalogImportError("CATALOG_VISION_PDF_PAGES","Selecciona un PDF de hasta 3 páginas. Puedes dividir la carta en varios archivos.");
    const images:string[]=[];
    for(let page=1;page<=pages;page++) {
      if(deadline-Date.now()<1000) throw new CatalogImportError("CATALOG_TIMEOUT","No se pudo preparar el PDF a tiempo. Conserva el archivo y reintenta.");
      const prefix=join(directory,`page-${page}`);
      await run("pdftoppm",["-f",String(page),"-l",String(page),"-singlefile","-scale-to","2600","-jpeg",source,prefix],Math.min(15000,deadline-Date.now()));
      const image=await readFile(`${prefix}.jpg`);
      if(image.length>MAX_BYTES) throw new CatalogImportError("CATALOG_FILE_INVALID","Divide el PDF en páginas más pequeñas.");
      images.push(`data:image/jpeg;base64,${image.toString("base64")}`);
    }
    return images;
  } finally {try {if(directory)await rm(directory,{recursive:true,force:true});}finally{active--;}}
}

async function readPages(path: string, directory: string): Promise<{ services: ImportedService[]; ocrPages: number }> {
  const deadline = Date.now() + 90_000;
  const { stdout } = await run("pdfinfo", [path]);
  const count = Number(stdout.match(/^Pages:\s*(\d+)/mi)?.[1] ?? 0);
  if (!Number.isInteger(count) || count < 1 || count > MAX_PAGES)
    throw new CatalogImportError("CATALOG_PAGES_INVALID", `El PDF debe tener entre 1 y ${MAX_PAGES} páginas.`);
  const services: ImportedService[] = [];
  let ocrPages = 0;
  for (let page = 1; page <= count; page++) {
    if (Date.now() >= deadline) throw new CatalogImportError("CATALOG_TIMEOUT", "La lectura del documento tardó demasiado.");
    const extracted = await run("pdftotext", ["-f", String(page), "-l", String(page), "-bbox", "-enc", "UTF-8", path, "-"], Math.min(12000, deadline - Date.now()));
    const words=catalogPdfWords(extracted.stdout);
    let rows = words.length ? extractCatalogLayout(words) : extractCatalogText(extracted.stdout);
    // OCR only the pages without enough reliable priced rows, including mixed PDFs.
    if (rows.length === 0) {
      const prefix = join(directory, `page-${page}`);
      await run("pdftoppm", ["-f", String(page), "-l", String(page), "-singlefile", "-scale-to", "2200", "-png", path, prefix], Math.min(20000, deadline - Date.now()));
      rows = await imageServices(`${prefix}.png`, Math.min(20000, deadline - Date.now()));
      ocrPages++;
    }
    services.push(...rows);
    if(services.length>40) break;
  }
  return { services, ocrPages };
}

/** Untrusted documents stay in a private temporary directory and are never logged or retained. */
export async function extractCatalogDocument(source: "image" | "pdf", mime: string, encoded: string): Promise<{
  services: ImportedService[]; method: "ocr" | "direct" | "mixed";
}> {
  const bytes = catalogDocumentBytes(source, mime, encoded);
  if (active >= 2) throw new CatalogImportError("CATALOG_BUSY", "Hay otra lectura en curso. Inténtalo en un momento.");
  active++;
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), "go-catalog-"));
    const path = join(directory, source === "pdf" ? "source.pdf" : mime === "image/png" ? "source.png" : "source.jpg");
    await writeFile(path, bytes, { mode: 0o600 });
    let services: ImportedService[], method: "ocr" | "direct" | "mixed";
    if (source === "image") {
      services = await imageServices(path);
      method = "ocr";
    } else {
      const pages = await readPages(path, directory);
      services = pages.services;
      method = pages.ocrPages === 0 ? "direct" : "mixed";
    }
    const seen=new Set<string>();
    return { services:services.filter(row=>{const key=JSON.stringify([row.category,row.name,row.variant,row.price]).toLocaleLowerCase("es");if(seen.has(key))return false;seen.add(key);return true;}), method };
  } catch (error) {
    if (error instanceof CatalogImportError) throw error;
    throw new CatalogImportError("CATALOG_DOCUMENT_FAILED", "No se pudo leer el documento. Comprueba que no esté protegido y vuelve a intentarlo.");
  } finally {
    try { if (directory) await rm(directory, { recursive: true, force: true }); }
    finally { active--; }
  }
}

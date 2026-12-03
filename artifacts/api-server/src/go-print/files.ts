import { createHash } from "node:crypto";
import { PRINT_LIMITS, PrintRuleError } from "@workspace/api-zod/go-print";

export type PrintAnalysis =
  | { verdict: "validated"; sha256: string; page_count: number }
  | { verdict: "rejected"; reason: string }
  | { verdict: "unavailable"; reason: string };
export interface PrintAnalyzer {
  readonly name: string;
  analyze(bytes: Buffer, mime: string): Promise<PrintAnalysis>;
}
export const unavailablePrintAnalyzer: PrintAnalyzer = Object.freeze({
  name: "unavailable",
  async analyze() { return { verdict: "unavailable" as const, reason: "RELIABLE_ANALYZER_NOT_CONFIGURED" }; },
});
export const printDigest = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
function reject(code: string): never { throw new PrintRuleError(code); }

const crcTable = Uint32Array.from({ length: 256 },(_,value) => {
  for (let bit=0;bit<8;bit++) value=(value>>>1)^(0xedb88320&-(value&1));
  return value>>>0;
});
function crc32(bytes: Buffer) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc=(crc>>>8)^crcTable[(crc^byte)&0xff];
  return (crc ^ 0xffffffff) >>> 0;
}
function dimensions(width: number, height: number) {
  if (!width || !height || width > 25000 || height > 25000 || width * height > 40000000)
    reject("IMAGE_DIMENSION_LIMIT");
}
function png(bytes: Buffer) {
  if (!bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) reject("FILE_CONTENT_MISMATCH");
  let offset = 8, header = false, data = false, chunks = 0;
  while (offset + 12 <= bytes.length) {
    if (++chunks > 10000) reject("FILE_STRUCTURE_LIMIT");
    const size = bytes.readUInt32BE(offset), type = bytes.toString("ascii", offset + 4, offset + 8);
    const end = offset + 12 + size;
    if (end > bytes.length || !/^[A-Za-z]{4}$/.test(type)) reject("INVALID_PNG");
    if (crc32(bytes.subarray(offset + 4, end - 4)) !== bytes.readUInt32BE(end - 4)) reject("INVALID_PNG_CRC");
    if (!header) {
      if (type !== "IHDR" || size !== 13) reject("INVALID_PNG");
      dimensions(bytes.readUInt32BE(offset + 8), bytes.readUInt32BE(offset + 12));
      const depth = bytes[offset + 16], color = bytes[offset + 17];
      const depths: Record<number, number[]> = { 0: [1,2,4,8,16], 2: [8,16], 3: [1,2,4,8], 4: [8,16], 6: [8,16] };
      if (!depths[color]?.includes(depth) || bytes[offset + 18] !== 0 || bytes[offset + 19] !== 0 || bytes[offset + 20] > 1)
        reject("INVALID_PNG");
      header = true;
    } else if (type === "IHDR") reject("INVALID_PNG");
    if (["acTL", "fcTL", "fdAT"].includes(type)) reject("ANIMATED_IMAGE_NOT_SUPPORTED");
    if (type === "IDAT") data = true;
    if (type === "IEND") {
      if (size !== 0 || !data || end !== bytes.length) reject("INVALID_PNG");
      return;
    }
    offset = end;
  }
  reject("INVALID_PNG");
}
function jpeg(bytes: Buffer) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) reject("FILE_CONTENT_MISMATCH");
  let offset = 2, frame = false, scan = false, markers = 0;
  while (offset < bytes.length) {
    if (++markers > 100000) reject("FILE_STRUCTURE_LIMIT");
    if (bytes[offset++] !== 0xff) reject("INVALID_JPEG");
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9) {
      if (!frame || !scan || offset !== bytes.length) reject("INVALID_JPEG");
      return;
    }
    if (marker === undefined || marker === 0 || marker === 0xd8) reject("INVALID_JPEG");
    if (offset + 2 > bytes.length) reject("INVALID_JPEG");
    const size = bytes.readUInt16BE(offset);
    if (size < 2 || offset + size > bytes.length) reject("INVALID_JPEG");
    if ([0xc0,0xc1,0xc2].includes(marker)) {
      if (size < 8) reject("INVALID_JPEG");
      dimensions(bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3));
      frame = true;
    } else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4,0xc8,0xcc].includes(marker)) reject("JPEG_ENCODING_NOT_SUPPORTED");
    offset += size;
    if (marker === 0xda) {
      if (!frame) reject("INVALID_JPEG");
      scan = true;
      while (offset < bytes.length) {
        if (bytes[offset++] !== 0xff) continue;
        const next = bytes[offset];
        if (next === 0 || (next >= 0xd0 && next <= 0xd7)) { offset++; continue; }
        offset--; break;
      }
    }
  }
  reject("INVALID_JPEG");
}
function pdf(bytes: Buffer) {
  const text = bytes.toString("latin1");
  if (!/^%PDF-(?:1\.[0-7]|2\.0)(?:\r|\n)/.test(text)) reject("FILE_CONTENT_MISMATCH");
  if (!/%%EOF[\x00\x09\x0a\x0c\x0d\x20]*$/.test(text) || !/\bobj\b/.test(text) || !/\bstartxref\s+\d+\s+%%EOF/.test(text)) reject("INVALID_PDF");
  // Decode escaped PDF names before conservative active-content rejection.
  const decoded = text.replace(/#([a-f\d]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex,16)));
  if (/\/(?:JavaScript|JS|OpenAction|AA|Launch|EmbeddedFile|Filespec|RichMedia|XFA|AcroForm|Encrypt|GoToR|URI|SubmitForm|ImportData)\b/i.test(decoded))
    reject("ACTIVE_PDF_REJECTED");
}
// Preflight examines bytes and structural limits. It NEVER declares a document
// safe: decompression, full decoding, malware and active-content analysis still
// require the isolated trusted analyzer. Unknown/unsupported input fails closed.
export function preflightPrintFile(bytes: Buffer, mime: string, filename?:string) {
  if (!bytes.length || bytes.length > PRINT_LIMITS.fileBytes) reject("FILE_SIZE_EXCEEDED");
  if(filename!==undefined){
    const ext=/\.([a-z0-9]+)$/i.exec(filename)?.[1].toLowerCase();
    if(!ext||({pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png"} as Record<string,string>)[ext]!==mime)reject("FILE_CONTENT_MISMATCH");
  }
  if (mime === "application/pdf") pdf(bytes);
  else if (mime === "image/png") png(bytes);
  else if (mime === "image/jpeg") jpeg(bytes);
  else reject("FILE_TYPE_NOT_SUPPORTED");
  return { sha256: printDigest(bytes), validation: "preflight_only" as const };
}

export interface PrintStorage {
  put(key: string, bytes: Buffer, mime: string): Promise<void>;
  get(key: string, maxBytes: number): Promise<Buffer>;
  delete(key: string): Promise<void>;
}
export class SupabasePrintStorage implements PrintStorage {
  private activeReads=0;
  constructor(private readonly url: string, private readonly key: string, private readonly request: typeof fetch = fetch) {
    if (!/^https:\/\//.test(url) || !key) reject("PRINT_STORAGE_NOT_CONFIGURED");
  }
  private async call(method: string, key: string, body?: Buffer, mime?: string) {
    if (!/^[a-f\d-]+\/[a-f\d-]+\/[a-f\d-]+\/[a-f\d-]+\.bin$/.test(key)) reject("INVALID_STORAGE_KEY");
    const response = await this.request(`${this.url.replace(/\/$/,"")}/storage/v1/object/go-print-documents/${key}`, {
      method, headers: { apikey: this.key, Authorization: `Bearer ${this.key}`,
        ...(mime ? { "Content-Type": mime, "x-upsert": "false" } : {}) },
      ...(body ? { body: new Uint8Array(body) } : {}), signal: AbortSignal.timeout(20000), redirect: "error",
    });
    if (!response.ok && !(method === "DELETE" && response.status === 404)) reject("PRINT_STORAGE_UNAVAILABLE");
    return response;
  }
  async put(key: string, bytes: Buffer, mime: string) { await this.call("POST",key,bytes,mime); }
  async delete(key: string) { await this.call("DELETE",key); }
  async get(key: string, maxBytes: number) {
    if(this.activeReads>=2)reject("PRINT_DOWNLOAD_BUSY");this.activeReads++;
    try{
    const response = await this.call("GET",key);
    const chunks: Buffer[] = []; let length = 0;
    if (!response.body) reject("PRINT_STORAGE_UNAVAILABLE");
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        length += value.length; if (length > maxBytes) { await reader.cancel(); reject("STORED_FILE_SIZE_MISMATCH"); }
        chunks.push(Buffer.from(value));
      }
    } finally { reader.releaseLock(); }
    return Buffer.concat(chunks);
    }finally{this.activeReads--;}
  }
}

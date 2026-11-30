import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { isIP } from "node:net";
import { Unzip, UnzipInflate } from "fflate";
import { validatedKiriModel, type ExtractedSpaceModel } from "./spaceModelArchive";

const MAX_ARCHIVE_BYTES = 250_000_000;
const MAX_MODEL_BYTES = 40_000_000;
const ARCHIVE_PART_BYTES = 30_000_000;
export type ArchiveCapture = {
  onPart: (index: number, bytes: Uint8Array) => Promise<void>;
  onComplete: (parts: number, bytes: number) => Promise<void>;
};

/** Tee the exact provider archive into bounded private parts before parsing.
 * The completion callback writes a manifest only after every part is durable. */
export async function* captureArchiveChunks(chunks: AsyncIterable<Uint8Array>, capture: ArchiveCapture) {
  let pending = Buffer.allocUnsafe(ARCHIVE_PART_BYTES), used = 0, index = 0, total = 0;
  for await (const chunk of chunks) {
    total += chunk.length;
    if (total > MAX_ARCHIVE_BYTES) throw Error(`KIRI archive exceeds ${MAX_ARCHIVE_BYTES} bytes`);
    let offset = 0;
    while (offset < chunk.length) {
      const take = Math.min(ARCHIVE_PART_BYTES - used, chunk.length - offset);
      Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
        .copy(pending, used, offset, offset + take);
      offset += take; used += take;
      if (used === ARCHIVE_PART_BYTES) {
        await capture.onPart(index++, pending);
        pending = Buffer.allocUnsafe(ARCHIVE_PART_BYTES); used = 0;
      }
    }
    yield chunk;
  }
  if (used) await capture.onPart(index++, pending.subarray(0, used));
  await capture.onComplete(index, total);
}

/** Node's HTTPS client can request all DNS answers. Its lookup callback then
 * requires an array, even when we intentionally pin a single public address. */
export function pinnedPublicLookup(address: string) {
  return (_hostname: string, options: { all?: boolean }, callback: (...args: any[]) => void) => {
    if (options.all) callback(null, [{ address, family: 4 }]);
    else callback(null, address, 4);
  };
}

/** Reject internal, link-local and documentation hosts before connecting. */
export function publicAssetIpv4(value: string) {
  if (isIP(value) !== 4) return false;
  const [a, b, c] = value.split(".").map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2))))
    || (a === 198 && (b === 18 || b === 19))
    || (a === 203 && b === 0 && c === 113));
}

/** Read a potentially large ZIP without retaining it in memory. Only one mesh
 * and one optional splat, each within the private bucket's 40 MB limit, survive. */
export async function extractKiriModelStream(chunks: AsyncIterable<Uint8Array>,
  maxMeshBytes = MAX_MODEL_BYTES) {
  let archiveBytes = 0;
  let fatal: Error | null = null;
  const claimed = new Set<"mesh" | "splat">();
  const found: ExtractedSpaceModel[] = [];
  const inventory = { glb: 0, glbBytes: 0, glbTooLarge: 0, glbInvalid: 0,
    ply: 0, plyBytes: 0, plyTooLarge: 0, other: 0 };
  const unzip = new Unzip(file => {
    const kind = /\.glb$/i.test(file.name) ? "mesh" : /\.ply$/i.test(file.name) ? "splat" : null;
    if (!kind) { inventory.other++; return; }
    if (kind === "mesh") { inventory.glb++; inventory.glbBytes = Math.max(inventory.glbBytes, file.originalSize ?? 0); }
    else { inventory.ply++; inventory.plyBytes = Math.max(inventory.plyBytes, file.originalSize ?? 0); }
    const limit = kind === "mesh" ? maxMeshBytes : MAX_MODEL_BYTES;
    if (file.originalSize !== undefined && file.originalSize > limit) {
      if (kind === "mesh") inventory.glbTooLarge++; else inventory.plyTooLarge++;
      return;
    }
    if (claimed.has(kind)) return;
    claimed.add(kind);
    const parts: Buffer[] = [];
    let size = 0;
    file.ondata = (error, bytes, final) => {
      if (fatal) return;
      if (error) { fatal = Error("KIRI model ZIP could not be decompressed"); return; }
      size += bytes.length;
      if (size > limit) {
        if (kind === "mesh") inventory.glbTooLarge++; else inventory.plyTooLarge++;
        file.terminate();
        return;
      }
      if (bytes.length) parts.push(Buffer.from(bytes));
      if (final) {
        const model = validatedKiriModel(file.name, Buffer.concat(parts, size), limit);
        if (model) found.push(model);
        else if (kind === "mesh") inventory.glbInvalid++;
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  for await (const chunk of chunks) {
    archiveBytes += chunk.length;
    if (archiveBytes > MAX_ARCHIVE_BYTES) throw Error(`KIRI archive exceeds ${MAX_ARCHIVE_BYTES} bytes`);
    unzip.push(chunk);
    if (fatal) throw fatal;
  }
  unzip.push(new Uint8Array(0), true);
  if (fatal) throw fatal;
  if (!found.some(file => file.kind === "mesh"))
    throw Error(`KIRI ZIP lacks usable GLB: archive=${archiveBytes}, glb=${inventory.glb}/${inventory.glbBytes}, `
      + `large=${inventory.glbTooLarge}, invalid=${inventory.glbInvalid}, `
      + `ply=${inventory.ply}/${inventory.plyBytes}, plyLarge=${inventory.plyTooLarge}, other=${inventory.other}`);
  return found.sort((a, b) => a.kind === b.kind ? 0 : a.kind === "mesh" ? -1 : 1);
}

/** KIRI supplies a short-lived signed URL, sometimes on a CDN. Pin its resolved
 * public IPv4 address so redirects or DNS rebinding cannot reach private hosts. */
export async function downloadKiriModels(url: URL, capture?: ArchiveCapture,
  maxMeshBytes = MAX_MODEL_BYTES): Promise<ExtractedSpaceModel[]> {
  if (url.protocol !== "https:" || url.port || url.username || url.password || isIP(url.hostname)
    || !url.hostname.includes(".") || url.hostname.endsWith(".local"))
    throw Error("KIRI returned an unsafe archive URL");
  const answers = await lookup(url.hostname, { family: 4, all: true });
  if (!answers.length || answers.some(row => !publicAssetIpv4(row.address)))
    throw Error("KIRI archive host did not resolve to public IPv4");
  const response = await new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
    const request = get(url, { timeout: 180_000, lookup: pinnedPublicLookup(answers[0].address) }, resolve);
    request.once("timeout", () => request.destroy(Error("KIRI archive timed out")));
    request.once("error", reject);
  });
  const length = Number(response.headers["content-length"] ?? 0);
  if (response.statusCode !== 200 || (Number.isFinite(length) && length > MAX_ARCHIVE_BYTES)) {
    response.destroy();
    throw Error(response.statusCode !== 200 ? `KIRI archive HTTP ${response.statusCode ?? 0}`
      : `KIRI archive size ${length} exceeds ${MAX_ARCHIVE_BYTES} bytes`);
  }
  if (!capture) return extractKiriModelStream(response, maxMeshBytes);
  return extractKiriModelStream(captureArchiveChunks(response, capture), maxMeshBytes);
}

import { Unzip, UnzipInflate } from "fflate";
import { createChunkDataPool, MemoryFileSystem, MemoryReadFileSystem, readFile, WebPCodec, writeSource } from "@playcanvas/splat-transform";
import { fileURLToPath } from "node:url";

const MAX_ARCHIVE_BYTES = 250_000_000;
const MAX_PLY_BYTES = 180_000_000;
const MAX_SOG_BYTES = 39_000_000;

/** Extract only the original Gaussian PLY. No provider request or mesh reprocessing occurs here. */
export async function extractPrivateSplat(chunks: AsyncIterable<Uint8Array>): Promise<Uint8Array> {
  let total = 0;
  let error: Error | null = null;
  let result: Uint8Array | null = null;
  let claimed = false;
  const unzip = new Unzip(file => {
    if (claimed || !/\.ply$/i.test(file.name)) return;
    if (file.originalSize && file.originalSize > MAX_PLY_BYTES) {
      error = Error("Original Gaussian file exceeds the private processing limit");
      return;
    }
    claimed = true;
    const parts: Buffer[] = [];
    let size = 0;
    file.ondata = (cause, data, final) => {
      if (cause) { error = Error("Original Gaussian file could not be decompressed"); return; }
      size += data.length;
      if (size > MAX_PLY_BYTES) { error = Error("Original Gaussian file exceeds the private processing limit"); file.terminate(); return; }
      if (data.length) parts.push(Buffer.from(data));
      if (final) {
        const bytes = Buffer.concat(parts, size);
        if (bytes.subarray(0, 4).toString("ascii") !== "ply\n"
          || !bytes.subarray(0, Math.min(bytes.length, 8192)).includes(Buffer.from("end_header\n")))
          error = Error("Original Gaussian file is invalid");
        else result = bytes;
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  for await (const chunk of chunks) {
    total += chunk.length;
    if (total > MAX_ARCHIVE_BYTES) throw Error("Private reconstruction archive is too large");
    unzip.push(chunk);
    if (error) throw error;
  }
  unzip.push(new Uint8Array(0), true);
  if (error) throw error;
  if (!result) throw Error("Private reconstruction archive has no Gaussian PLY");
  return result;
}

/** Produce a compressed visual-only SOG from the archived PLY, preserving every Gaussian. */
export async function preparePrivateSog(ply: Uint8Array): Promise<{ bytes: Uint8Array; splats: number }> {
  if (ply.length < 100 || ply.length > MAX_PLY_BYTES || Buffer.from(ply.subarray(0, 4)).toString("ascii") !== "ply\n")
    throw Error("Original Gaussian file is invalid");
  const input = new MemoryReadFileSystem();
  WebPCodec.wasmUrl = process.env.GO_SPLAT_WEBP_WASM
    ?? fileURLToPath(new URL("./webp.wasm", import.meta.url));
  input.set("original.ply", ply);
  const pool = createChunkDataPool({ maxPooledBytes: 64_000_000 });
  let sources: Awaited<ReturnType<typeof readFile>> = [];
  try {
    sources = await readFile({ filename: "original.ply", inputFormat: "ply", fileSystem: input });
    if (sources.length !== 1 || sources[0].meta.numGaussians < 1)
      throw Error("Original Gaussian data is empty");
    const output = new MemoryFileSystem();
    await writeSource({ filename: "visual.sog", outputFormat: "sog-bundle",
      source: sources[0], pool, options: { sogVersion: 2, sogPaletteSize: 1024,
        iterations: 1 } }, output);
    const bytes = output.results.get("visual.sog");
    if (!bytes || bytes.length < 100 || bytes.length > MAX_SOG_BYTES)
      throw Error("Compressed Gaussian scene is invalid or too large");
    return { bytes, splats: sources[0].meta.numGaussians };
  } finally {
    for (const source of sources) await source.close();
    pool.destroy();
  }
}

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

const exec = promisify(execFile);
const MOBILE_LIMIT = 39_000_000;

/** Produce a bounded GLB for the existing mobile viewer. The original ZIP stays
 * private and untouched; this is an explicitly uncalibrated visual derivative. */
export async function optimizeSpaceGlb(original: Uint8Array): Promise<Uint8Array> {
  if (original.length <= MOBILE_LIMIT) return original;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const document = await io.readBinary(original);
  if (!document.getRoot().listMeshes().length) throw Error("The model has no mesh geometry");
  const textures = document.getRoot().listTextures();
  const textureBytes = textures.reduce((sum, texture) => sum + (texture.getImage()?.length ?? 0), 0);
  console.info("GO_SPACES_MODEL_INSPECT", { originalBytes: original.length,
    meshes: document.getRoot().listMeshes().length, textures: textures.length, textureBytes });
  let output = await io.writeBinary(document);
  if (output.length <= MOBILE_LIMIT) return output;
  const folder = await mkdtemp(join(tmpdir(), "go-space-model-"));
  try {
    for (const dimension of [2048, 1024, 512, 256]) {
      let index = 0;
      for (const texture of document.getRoot().listTextures()) {
        const source = texture.getImage();
        const mime = texture.getMimeType();
        if (!source || source.length < 100_000 || !["image/jpeg", "image/png"].includes(mime)) continue;
        const ext = mime === "image/jpeg" ? "jpg" : "png";
        const input = join(folder, `in-${index}.${ext}`), result = join(folder, `out-${index}.${ext}`);
        index++;
        await writeFile(input, source, { mode: 0o600 });
        await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-i", input,
          "-vf", `scale=${dimension}:${dimension}:force_original_aspect_ratio=decrease`,
          "-frames:v", "1", ...(ext === "jpg" ? ["-q:v", "5"] : []), "-y", result],
        { timeout: 60_000, maxBuffer: 32_768, windowsHide: true });
        const reduced = await readFile(result);
        if (reduced.length < source.length) texture.setImage(reduced);
      }
      output = await io.writeBinary(document);
      if (output.length <= MOBILE_LIMIT) return output;
    }
    throw Error(`Mobile model still exceeds private storage: ${output.length} bytes, textures ${textureBytes}`);
  } finally { await rm(folder, { recursive: true, force: true }); }
}

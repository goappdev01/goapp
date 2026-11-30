import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { NodeIO, type Document } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";

const exec = promisify(execFile);
const MOBILE_LIMIT = 39_000_000;

/** Photogrammetry exports often repeat every triangle corner. Reuse vertices
 * only when geometry and material coordinates agree; keep original attributes
 * for the eventual compacted derivative. */
function weldIndices(primitive: ReturnType<Document["createPrimitive"]>, indices: Uint32Array) {
  const keys = primitive.listSemantics().filter(semantic => !["NORMAL", "TANGENT"].includes(semantic))
    .map(semantic => { const attribute = primitive.getAttribute(semantic);
      return { array: attribute?.getArray(), width: attribute?.getElementSize() ?? 0 }; })
    .filter((entry): entry is { array: NonNullable<typeof entry.array>; width: number } => !!entry.array);
  const positions = primitive.getAttribute("POSITION");
  const count = positions?.getCount() ?? 0;
  if (!count || !keys.length) return { indices, unique: count };
  const buckets = new Map<number, number | number[]>();
  const remap = new Uint32Array(count);
  let unique = 0;
  const equal = (left: number, right: number) => keys.every(({ array, width }) => {
    for (let component = 0; component < width; component++)
      if (array[left * width + component] !== array[right * width + component]) return false;
    return true;
  });
  for (let vertex = 0; vertex < count; vertex++) {
    let hash = 2166136261;
    for (const { array, width } of keys) {
      for (let component = 0; component < width; component++)
        hash = Math.imul(hash ^ (array[vertex * width + component] * 1_000_000 | 0), 16777619);
    }
    const entry = buckets.get(hash);
    let matching: number | undefined;
    if (typeof entry === "number") {
      if (equal(vertex, entry)) matching = entry;
      else buckets.set(hash, [entry, vertex]);
    } else if (entry) {
      matching = entry.find(other => equal(vertex, other));
      if (matching === undefined) entry.push(vertex);
    } else buckets.set(hash, vertex);
    remap[vertex] = matching === undefined ? vertex : matching;
    if (matching === undefined) unique++;
  }
  if (unique === count) return { indices, unique };
  const welded = new Uint32Array(indices.length);
  for (let index = 0; index < indices.length; index++) welded[index] = remap[indices[index]];
  return { indices: welded, unique };
}

/** Retain the original ZIP; compact every attribute using the same vertex map as
 * the simplified triangles, so texture coordinates and normals remain aligned. */
export async function simplifyGeometry(document: Document, ratio: number): Promise<{ before: number; after: number; error: number }> {
  await MeshoptSimplifier.ready;
  let before = 0, after = 0, maxError = 0;
  for (const mesh of document.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) {
    if (primitive.getMode() !== 4 || primitive.listTargets().length) continue;
    const position = primitive.getAttribute("POSITION");
    const positions = position?.getArray();
    if (!(positions instanceof Float32Array) || position?.getElementSize() !== 3) continue;
    const count = position.getCount();
    const buffer = position.getBuffer();
    if (!buffer) throw Error("Model geometry buffer is missing");
    const oldIndices = primitive.getIndices()?.getArray();
    const rawIndices = oldIndices ? Uint32Array.from(oldIndices) : Uint32Array.from({ length: count }, (_, index) => index);
    const welded = weldIndices(primitive, rawIndices);
    const indices = welded.indices;
    console.info("GO_SPACES_MODEL_WELD", { vertices: count, uniqueVertices: welded.unique,
      triangles: indices.length / 3 });
    if (indices.length < 6 || indices.length % 3) continue;
    const target = Math.max(3, Math.floor(indices.length * ratio / 3) * 3);
    let simplifyIndices = indices, simplifyPositions = positions;
    let originalVertex: Uint32Array | null = null;
    if (welded.unique < count) {
      simplifyIndices = Uint32Array.from(indices);
      const [denseMap, denseCount] = MeshoptSimplifier.compactMesh(simplifyIndices);
      const densePositions = new Float32Array(denseCount * 3);
      originalVertex = new Uint32Array(denseCount);
      for (let old = 0; old < denseMap.length; old++) {
        const next = denseMap[old];
        if (next === 0xffffffff) continue;
        originalVertex[next] = old;
        densePositions.set(positions.subarray(old * 3, old * 3 + 3), next * 3);
      }
      simplifyPositions = densePositions;
    }
    const [reduced, error] = MeshoptSimplifier.simplify(simplifyIndices, simplifyPositions, 3, target, 1);
    const simplified = originalVertex ? Uint32Array.from(reduced, index => originalVertex![index]) : reduced;
    if (simplified.length < 3 || simplified.length >= indices.length) continue;
    const [remap, vertexCount] = MeshoptSimplifier.compactMesh(simplified);
    for (const semantic of primitive.listSemantics()) {
      const source = primitive.getAttribute(semantic);
      if (!source) continue;
      const array = source.getArray();
      if (!array) throw Error(`Model attribute ${semantic} is empty`);
      const width = source.getElementSize();
      const reduced = array.slice(0, vertexCount * width);
      for (let sourceIndex = 0; sourceIndex < remap.length; sourceIndex++) {
        const destinationIndex = remap[sourceIndex];
        if (destinationIndex === 0xffffffff) continue;
        for (let element = 0; element < width; element++)
          reduced[destinationIndex * width + element] = array[sourceIndex * width + element];
      }
      primitive.setAttribute(semantic, document.createAccessor().setName(source.getName())
        .setType(source.getType()).setArray(reduced).setBuffer(source.getBuffer())
        .setNormalized(source.getNormalized()));
      if (source.listParents().length === 1) source.dispose();
    }
    const previous = primitive.getIndices();
    const compactIndices = vertexCount <= 65535 ? Uint16Array.from(simplified) : Uint32Array.from(simplified);
    primitive.setIndices(document.createAccessor().setArray(compactIndices)
      .setBuffer(buffer));
    if (previous && previous.listParents().length === 1) previous.dispose();
    before += indices.length / 3;
    after += simplified.length / 3;
    maxError = Math.max(maxError, error);
  }
  return { before, after, error: maxError };
}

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
    for (const ratio of [0.18, 0.75, 0.66, 0.62]) {
      const result = await simplifyGeometry(document, ratio);
      if (!result.before || result.after >= result.before) break;
      output = await io.writeBinary(document);
      console.info("GO_SPACES_MODEL_SIMPLIFIED", { beforeTriangles: result.before,
        afterTriangles: result.after, relativeError: result.error, bytes: output.length });
      if (output.length <= MOBILE_LIMIT) return output;
    }
    throw Error(`Mobile model still exceeds private storage: ${output.length} bytes, textures ${textureBytes}`);
  } finally { await rm(folder, { recursive: true, force: true }); }
}

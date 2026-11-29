import { unzipSync } from "fflate";

export type ExtractedSpaceModel = { kind: "mesh" | "splat"; mimeType: string;
  extension: "glb" | "ply"; bytes: Uint8Array };

/** KIRI returns a ZIP. Extract only bounded geometry, never filesystem paths. */
export function extractKiriModels(archive: Uint8Array): ExtractedSpaceModel[] {
  if (archive.length < 4 || archive.length > 40_000_000
    || archive[0] !== 0x50 || archive[1] !== 0x4b || archive[2] !== 3 || archive[3] !== 4)
    throw Error("El archivo de reconstrucción no es un ZIP válido de hasta 40 MB.");
  let meshSeen = false, splatSeen = false;
  const files = unzipSync(archive, { filter: file => {
    if (file.originalSize < 12 || file.originalSize > 40_000_000) return false;
    if (/\.glb$/i.test(file.name) && !meshSeen) { meshSeen = true; return true; }
    if (/\.ply$/i.test(file.name) && !splatSeen) { splatSeen = true; return true; }
    return false;
  } });
  const found: ExtractedSpaceModel[] = [];
  for (const [name, bytes] of Object.entries(files)) {
    if (bytes.length < 12 || bytes.length > 40_000_000) continue;
    if (/\.glb$/i.test(name) && !found.some(row => row.kind === "mesh")
      && Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "glTF"
      && new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true) === 2
      && new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8, true) === bytes.length)
      found.push({ kind: "mesh", mimeType: "model/gltf-binary", extension: "glb", bytes });
    if (/\.ply$/i.test(name) && !found.some(row => row.kind === "splat")
      && Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "ply\n")
      found.push({ kind: "splat", mimeType: "application/octet-stream", extension: "ply", bytes });
  }
  if (!found.some(row => row.kind === "mesh"))
    throw Error("KIRI no entregó una malla GLB válida para seleccionar superficies.");
  return found;
}

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
export const MAX_PRIVATE_CAPTURE_BYTES = 120_000_000;
export const MAX_PREPARED_CAPTURE_BYTES = 40_000_000;
type VideoProbe = { streams?: { codec_name?: string; width?: number; height?: number }[];
  format?: { duration?: string } };
export type KiriPreparedVideo = { bytes: Uint8Array; durationSeconds: number;
  width: number; height: number; fileName: "captura.mp4";
  source: { durationSeconds: number; width: number; height: number; codec: string } };

function readProbe(value: string) {
  const data = JSON.parse(value) as VideoProbe;
  const stream = data.streams?.[0];
  const duration = Number(data.format?.duration);
  if (!stream || !Number.isFinite(duration) || duration <= 0 || duration > 180
    || !Number.isSafeInteger(stream.width) || !Number.isSafeInteger(stream.height)
    || stream.width! < 1 || stream.height! < 1)
    throw Error("El vídeo no tiene duración o dimensiones válidas para reconstrucción.");
  return { duration, width: stream.width!, height: stream.height!, codec: stream.codec_name ?? "" };
}

async function probe(path: string) {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=codec_name,width,height:format=duration", "-of", "json", path],
  { timeout: 20_000, maxBuffer: 32_768, windowsHide: true });
  return readProbe(stdout);
}

/** Inspect a private capture before it is stored, so the provider metadata comes
 * from the actual video rather than optional picker fields supplied by a phone. */
export async function inspectKiriVideo(source: Uint8Array, mimeType: string) {
  if (!["video/mp4", "video/quicktime"].includes(mimeType) || source.length < 12
    || source.length > MAX_PREPARED_CAPTURE_BYTES
    || Buffer.from(source.subarray(4, 8)).toString("ascii") !== "ftyp")
    throw Error("Captura de vídeo inválida.");
  const folder = await mkdtemp(join(tmpdir(), "go-space-probe-"));
  try {
    const input = join(folder, mimeType === "video/mp4" ? "input.mp4" : "input.mov");
    await writeFile(input, source, { mode: 0o600 });
    const details = await probe(input);
    if (details.width > 1920 || details.height > 1080)
      throw Error("Graba a 1080p o menos para reconstruir.");
    return { durationSeconds: Math.ceil(details.duration), width: details.width, height: details.height };
  } finally { await rm(folder, { recursive: true, force: true }); }
}

/** Prepare a private MP4 without trimming frames. The source remains untouched;
 * only the bounded H.264 derivative is retained by the caller. */
export async function prepareKiriVideo(source: Uint8Array, mimeType: string): Promise<KiriPreparedVideo> {
  if (!(["video/mp4", "video/quicktime"].includes(mimeType))
    || source.length < 12 || source.length > MAX_PRIVATE_CAPTURE_BYTES
    || Buffer.from(source.subarray(4, 8)).toString("ascii") !== "ftyp")
    throw Error("Captura de vídeo inválida.");
  const folder = await mkdtemp(join(tmpdir(), "go-space-kiri-"));
  try {
    const input = join(folder, mimeType === "video/mp4" ? "input.mp4" : "input.mov");
    await writeFile(input, source, { mode: 0o600 });
    const original = await probe(input);
    if (original.width > 1920 || original.height > 1080)
      throw Error("Graba en horizontal a 1080p o menos para reconstruir.");
    if (source.length <= MAX_PREPARED_CAPTURE_BYTES && mimeType === "video/mp4" && original.codec === "h264")
      return { bytes: source, durationSeconds: Math.ceil(original.duration),
        width: original.width, height: original.height, fileName: "captura.mp4",
        source: { durationSeconds: original.duration, width: original.width,
          height: original.height, codec: original.codec } };
    // Leave room for container overhead. CRF retains detail in quiet frames;
    // the rate ceiling keeps long captures inside the private upload limit.
    const bitrate = Math.min(12_000_000, Math.floor(38_500_000 * 8 / original.duration));
    let output = "", size = 0;
    for (const [attempt, factor] of [1, 0.85].entries()) {
      output = join(folder, `captura-${attempt}.mp4`);
      const ceiling = Math.floor(bitrate * factor);
      await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-i", input,
        "-map", "0:v:0", "-an", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-maxrate", String(ceiling),
        "-bufsize", String(ceiling * 2), "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", "-y", output],
      { timeout: 240_000, maxBuffer: 32_768, windowsHide: true });
      size = (await stat(output)).size;
      if (size >= 12 && size < MAX_PREPARED_CAPTURE_BYTES) break;
    }
    if (size < 12 || size >= MAX_PREPARED_CAPTURE_BYTES)
      throw Error("El MP4 procesado supera el límite de 40 MB.");
    const ready = await probe(output);
    if (ready.codec !== "h264" || ready.width > 1920 || ready.height > 1080
      || Math.abs(ready.duration - original.duration) > 0.5)
      throw Error("No se pudo preparar un MP4 compatible.");
    const bytes = await readFile(output);
    if (Buffer.from(bytes.subarray(4, 8)).toString("ascii") !== "ftyp")
      throw Error("El MP4 procesado no es válido.");
    return { bytes, durationSeconds: Math.ceil(ready.duration),
      width: ready.width, height: ready.height, fileName: "captura.mp4",
      source: { durationSeconds: original.duration, width: original.width,
        height: original.height, codec: original.codec } };
  } finally { await rm(folder, { recursive: true, force: true }); }
}

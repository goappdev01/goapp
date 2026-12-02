import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { displayVideoDimensions, fitVideoToKiriEnvelope, isSupportedSourceResolution,
  isWithinKiriEnvelope, normalizeVideoRotation } from "./spaceVideoOrientation";

const exec = promisify(execFile);
export const MAX_PRIVATE_CAPTURE_BYTES = 120_000_000;
export const MAX_PREPARED_CAPTURE_BYTES = 40_000_000;
type VideoProbe = { streams?: { codec_name?: string; width?: number; height?: number;
  tags?: { rotate?: string }; side_data_list?: { rotation?: number }[] }[];
  format?: { duration?: string } };
export type KiriPreparedVideo = { bytes: Uint8Array; durationSeconds: number;
  width: number; height: number; fileName: "captura.mp4";
  source: { durationSeconds: number; width: number; height: number; codec: string; rotation: number } };

function readProbe(value: string) {
  const data = JSON.parse(value) as VideoProbe;
  const stream = data.streams?.[0];
  const duration = Number(data.format?.duration);
  if (!stream || !Number.isFinite(duration) || duration <= 0 || duration > 180
    || !Number.isSafeInteger(stream.width) || !Number.isSafeInteger(stream.height)
    || stream.width! < 1 || stream.height! < 1)
    throw Error("El vídeo no tiene duración o dimensiones válidas para reconstrucción.");
  const width = stream.width!, height = stream.height!;
  const rotation = normalizeVideoRotation(stream.side_data_list?.find(item =>
    Number.isFinite(item.rotation))?.rotation ?? stream.tags?.rotate);
  const display = displayVideoDimensions(width, height, rotation);
  return { duration, width, height, codec: stream.codec_name ?? "", rotation,
    displayWidth: display.width, displayHeight: display.height };
}

async function probe(path: string) {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=codec_name,width,height:stream_tags=rotate:stream_side_data=rotation:format=duration",
    "-of", "json", path],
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
    if (!isSupportedSourceResolution(details.width, details.height))
      throw Error("La resolución del vídeo supera el límite seguro de preparación móvil.");
    const prepared = fitVideoToKiriEnvelope(details.displayWidth, details.displayHeight);
    // width/height describe the provider derivative. Keep the actual source geometry alongside it.
    return { durationSeconds: Math.ceil(details.duration), width: prepared.width, height: prepared.height,
      sourceWidth: details.width, sourceHeight: details.height, sourceRotation: details.rotation,
      sourceCodec: details.codec };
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
    if (!isSupportedSourceResolution(original.width, original.height))
      throw Error("La resolución del vídeo supera el límite seguro de preparación móvil.");
    const target = fitVideoToKiriEnvelope(original.displayWidth, original.displayHeight);
    if (source.length <= MAX_PREPARED_CAPTURE_BYTES && mimeType === "video/mp4"
      && original.codec === "h264" && original.rotation === 0
      && isWithinKiriEnvelope(original.width, original.height))
      return { bytes: source, durationSeconds: Math.ceil(original.duration),
        width: original.width, height: original.height, fileName: "captura.mp4",
        source: { durationSeconds: original.duration, width: original.width,
          height: original.height, codec: original.codec, rotation: original.rotation } };
    // Leave room for container overhead. CRF retains detail in quiet frames;
    // the rate ceiling keeps long captures inside the private upload limit.
    const bitrate = Math.min(12_000_000, Math.floor(38_500_000 * 8 / original.duration));
    let output = "", size = 0;
    for (const [attempt, factor] of [1, 0.85].entries()) {
      output = join(folder, `captura-${attempt}.mp4`);
      const ceiling = Math.floor(bitrate * factor);
      const filter = `scale=w=${target.width}:h=${target.height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${target.width}:${target.height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1`;
      await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-autorotate", "-i", input,
        "-map", "0:v:0", "-an", "-vf", filter,
        "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-maxrate", String(ceiling),
        "-bufsize", String(ceiling * 2), "-pix_fmt", "yuv420p", "-map_metadata", "-1",
        "-metadata:s:v:0", "rotate=0",
        "-movflags", "+faststart", "-y", output],
      { timeout: 240_000, maxBuffer: 32_768, windowsHide: true });
      size = (await stat(output)).size;
      if (size >= 12 && size < MAX_PREPARED_CAPTURE_BYTES) break;
    }
    if (size < 12 || size >= MAX_PREPARED_CAPTURE_BYTES)
      throw Error("El MP4 procesado supera el límite de 40 MB.");
    const ready = await probe(output);
    if (ready.codec !== "h264" || ready.rotation !== 0
      || !isWithinKiriEnvelope(ready.width, ready.height)
      || Math.abs(ready.duration - original.duration) > 0.5)
      throw Error("No se pudo preparar un MP4 compatible.");
    const bytes = await readFile(output);
    if (Buffer.from(bytes.subarray(4, 8)).toString("ascii") !== "ftyp")
      throw Error("El MP4 procesado no es válido.");
    return { bytes, durationSeconds: Math.ceil(ready.duration),
      width: ready.width, height: ready.height, fileName: "captura.mp4",
      source: { durationSeconds: original.duration, width: original.width,
        height: original.height, codec: original.codec, rotation: original.rotation } };
  } finally { await rm(folder, { recursive: true, force: true }); }
}

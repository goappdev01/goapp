#!/usr/bin/env node
/** Read-only offline audit. No provider, network request, credentials or application-data writes. */
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../../api-server/node_modules/esbuild/lib/main.js';
import jpeg from 'jpeg-js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const binaryDir = process.env.GO_VIDEO_TOOLS_DIR;
const binary = name => binaryDir ? join(binaryDir, `${name}${process.platform === 'win32' ? '.exe' : ''}`) : name;
const inputs = process.argv.slice(2);
if (!inputs.length) throw Error('Indica únicamente rutas a copias locales autorizadas de vídeo.');
const folder = await mkdtemp(join(tmpdir(), 'go-capture-full-review-'));
const load = async config => {
  const result = await build({ ...config, bundle: true, write: false, platform: 'node', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const current = await load({ entryPoints: [join(root, 'artifacts/go-app-mobile/components/espacios/captureGuideCore.ts')] });
const session = await load({ entryPoints: [join(root, 'artifacts/go-app-mobile/components/espacios/captureGuideSession.ts')] });
const previous = await load({ stdin: { contents: execFileSync('git',
  ['show', 'HEAD:artifacts/go-app-mobile/components/espacios/captureGuideCore.ts'],
  { cwd: root, encoding: 'utf8', windowsHide: true }), loader: 'ts' } });
const hash = data => createHash('sha256').update(data).digest('hex');
const reasonCounts = frames => frames.reduce((counts, frame) => {
  counts[frame.reason ?? 'accepted']++; return counts;
}, { accepted: 0, dark: 0, bright: 0, blur: 0 });
const reports = [];
for (const [videoIndex, inputArg] of inputs.entries()) {
  const input = resolve(inputArg), inputBytes = await readFile(input), before = hash(inputBytes);
  const probe = JSON.parse(execFileSync(binary('ffprobe'), ['-v', 'error', '-show_streams',
    '-show_format', '-of', 'json', input], { encoding: 'utf8', windowsHide: true, timeout: 20_000 }));
  const stream = probe.streams.find(stream => stream.codec_type === 'video');
  if (!stream) throw Error('El archivo no contiene vídeo.');
  const ptsProbe = JSON.parse(execFileSync(binary('ffprobe'), ['-v', 'error', '-threads', '1', '-select_streams', 'v:0',
    '-show_entries', 'frame=best_effort_timestamp_time', '-of', 'json', input],
  { encoding: 'utf8', windowsHide: true, timeout: 240_000, maxBuffer: 8_000_000 }));
  const pts = ptsProbe.frames.map(frame => Number(frame.best_effort_timestamp_time));
  if (!pts.length || pts.some(t => !Number.isFinite(t))) throw Error('Faltan tiempos reales de los fotogramas.');
  const rotation = stream.side_data_list?.find(data => Number.isFinite(data.rotation))?.rotation ?? Number(stream.tags?.rotate ?? 0);
  const swaps = Math.abs(rotation) % 180 === 90;
  const display = { width: swaps ? stream.height : stream.width, height: swaps ? stream.width : stream.height };
  const ratio = Math.min(256 / display.width, 256 / display.height, 1);
  const width = Math.max(2, Math.floor(display.width * ratio / 2) * 2);
  const height = Math.max(2, Math.floor(display.height * ratio / 2) * 2);
  const bytesPerFrame = width * height * 4;
  const [fpsNum, fpsDen] = stream.avg_frame_rate.split('/').map(Number);
  const fps = fpsNum / fpsDen;
  if (!Number.isFinite(fps) || fps <= 0) throw Error('La frecuencia de vídeo no es verificable.');
  const out = join(folder, `video-${videoIndex + 1}`); await mkdir(out);
  const frames = [], oldFrames = [], diagnostics = [], speech = [];
  const ledger = { lastAt: -Infinity, spoken: {} };
  const qualitySignal = { reason: null, since: 0, lastAt: 0 };
  let pending = Buffer.alloc(0), decoded = 0, errorText = '', changedSampleAt = -Infinity;
  const decoder = spawn(binary('ffmpeg'), ['-hide_banner', '-loglevel', 'error', '-nostdin', '-threads', '1', '-filter_threads', '1', '-i', input,
    '-map', '0:v:0', '-an', '-vf', `scale=${width}:${height},setsar=1`, '-fps_mode', 'passthrough',
    '-pix_fmt', 'rgba', '-f', 'rawvideo', 'pipe:1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  decoder.stderr.on('data', chunk => { errorText += chunk.toString().slice(0, 1000); });
  const completed = new Promise((resolve, reject) => {
    decoder.once('error', reject); decoder.once('close', code => code === 0 ? resolve() : reject(Error(`Error de decodificación: ${errorText.slice(0, 300)}`)));
  });
  const started = Date.now();
  for await (const chunk of decoder.stdout) {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    while (pending.length >= bytesPerFrame) {
      const pixels = { width, height, data: pending.subarray(0, bytesPerFrame) };
      const next = current.assessFrame(pixels), old = previous.assessFrame(pixels), time = pts[decoded];
      if (!Number.isFinite(time)) throw Error('La decodificación no coincide con los tiempos originales.');
      frames.push(next); oldFrames.push(old);
      diagnostics.push({ index: decoded, time, old: old.reason, reason: next.reason,
        light: next.light, detail: next.detail, edgeCoverage: next.edgeCoverage });
      if (session.sustainedQualityCorrection(qualitySignal, next.reason, time * 1000)
        && session.permitGuideVoice(ledger, next.reason, time * 1000)) speech.push({ at: time, reason: next.reason });
      if (time - changedSampleAt >= 8 && (old.reason !== next.reason || next.reason)) {
        await writeFile(join(out, `sample-${decoded}-${old.reason ?? 'ok'}-${next.reason ?? 'ok'}.jpg`),
          jpeg.encode(pixels, 90).data); changedSampleAt = time;
      }
      decoded++; pending = pending.subarray(bytesPerFrame);
    }
  }
  await completed;
  if (pending.length) throw Error('El decodificador devolvió un fotograma incompleto.');
  if (decoded !== pts.length) throw Error('Faltan fotogramas en la decodificación.');
  const duration = Number(stream.duration || probe.format.duration);
  const selectAt = time => {
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (pts[mid] < time) lo = mid + 1; else hi = mid; }
    return lo > 0 && Math.abs(pts[lo - 1] - time) < Math.abs(pts[lo] - time) ? lo - 1 : lo;
  };
  const windows = session.videoReviewWindows(duration).map(times => ({
    times, indices: times.map(selectAt), candidates: times.map(time => frames[selectAt(time)]),
  }));
  const best = windows.map(window => [...window.candidates]
    .sort((a, b) => Number(b.valid) - Number(a.valid) || b.detail - a.detail)[0]);
  const oldIndices = [.1, .3, .5, .7, .9].map(f => selectAt(f * duration));
  const after = hash(await readFile(input));
  if (after !== before) throw Error('El archivo fuente cambió durante el diagnóstico.');
  const report = {
    label: `video-${videoIndex + 1}`, input, inputHash: before, bytes: inputBytes.length,
    duration, encodedWidth: stream.width, encodedHeight: stream.height, displayWidth: display.width,
    displayHeight: display.height, rotation, codec: stream.codec_name, fps, declaredFrames: Number(stream.nb_frames) || null,
    decodedFrames: decoded, decodeErrors: errorText || null, analysisSize: { width, height },
    actualPresentationTimestampsUsed: true,
    allFramesOld: reasonCounts(oldFrames), allFramesCurrent: reasonCounts(frames),
    changedFromRejectToAccept: diagnostics.filter(f => f.old && !f.reason).length,
    changedFromAcceptToReject: diagnostics.filter(f => !f.old && f.reason).length,
    oldFiveSamples: { indices: oldIndices, counts: reasonCounts(oldIndices.map(i => oldFrames[i])) },
    correctedReview: { candidates: windows.flatMap(window => window.indices).length,
      candidateCounts: reasonCounts(windows.flatMap(window => window.candidates)),
      windows: best.length, acceptedWindows: best.filter(frame => frame.valid).length,
      extractionFailures: 0, counts: reasonCounts(best) },
    rejectedFrameTimes: diagnostics.filter(frame => frame.reason).map(frame => ({ index: frame.index, time: frame.time,
      reason: frame.reason, light: frame.light, detail: frame.detail, edgeCoverage: frame.edgeCoverage })),
    voicePolicyReplayOnImageSignals: speech,
    voiceReplayIsRecordedAudio: false, sourcePreserved: before === after,
    sensorTrajectoryAvailable: false, actualSectorCoverageVerified: false,
    processingMs: Date.now() - started,
    note: 'Full decode, identical shared quality core on FFmpeg-scaled pixels. No claim of native iPhone thumbnail/execution equivalence. No real motion, optical focus or geometric overlap inferred from these thresholds.',
  };
  await writeFile(join(out, 'frames.csv'), 'index,time,old,reason,light,detail,edgeCoverage\n'
    + diagnostics.map(d => [d.index, d.time, d.old ?? '', d.reason ?? '', d.light, d.detail, d.edgeCoverage].join(',')).join('\n'));
  await writeFile(join(out, 'summary.json'), JSON.stringify(report, null, 2));
  reports.push(report);
  console.log(JSON.stringify({ ...report, input: undefined, inputHash: undefined, reportDirectory: out }));
}
await writeFile(join(folder, 'summary.json'), JSON.stringify(reports, null, 2));
console.log(`REPORT_DIRECTORY=${folder}`);

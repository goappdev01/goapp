#!/usr/bin/env node
/** Select real decoded frames from an existing full audit. No source or audit mutation.
 * One best light/detail-accepted candidate per half-second; geometric overlap remains unverified. */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const [auditArg, outputArg] = process.argv.slice(2);
if (!auditArg || !outputArg) throw Error('Usage: full-audit-video-directory new-output-directory');
const audit = resolve(auditArg), output = resolve(outputArg);
const report = JSON.parse(await readFile(join(audit, 'summary.json'), 'utf8'));
const hash = data => createHash('sha256').update(data).digest('hex');
const before = hash(await readFile(report.input));
if (before !== report.inputHash || report.decodeErrors || report.declaredFrames !== report.decodedFrames)
  throw Error('Audit does not verify the exact complete source.');
const records = (await readFile(join(audit, 'frames.csv'), 'utf8')).trim().split(/\r?\n/).slice(1).map(line => {
  const [index, time, , reason, light, detail, edgeCoverage] = line.split(',');
  return { index: Number(index), time: Number(time), reason, light: Number(light), detail: Number(detail), edgeCoverage: Number(edgeCoverage) };
});
const groups = new Map(), rejected = {};
for (const frame of records) {
  if (frame.reason) { rejected[frame.reason] = (rejected[frame.reason] || 0) + 1; continue; }
  const group = Math.floor(frame.time * 2), previous = groups.get(group);
  if (!previous || frame.detail > previous.detail) groups.set(group, frame);
}
const selected = [...groups.values()].sort((a, b) => a.index - b.index);
await mkdir(output, { recursive: true });
await mkdir(join(output, 'images'), { recursive: true });
// Balance the expression: FFmpeg's expression parser rejects a long left-deep sum.
const balanced = values => values.length === 1 ? values[0]
  : `(${balanced(values.slice(0, Math.floor(values.length / 2)))}+${balanced(values.slice(Math.floor(values.length / 2)))})`;
if (!selected.length) throw Error('No accepted source frames.');
const expression = `select='${balanced(selected.map(frame => `eq(n,${frame.index})`))}'`;
const filter = join(output, 'select.filter'); await writeFile(filter, expression);
const ffmpeg = join(process.env.GO_VIDEO_TOOLS_DIR, 'ffmpeg.exe');
execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-threads', '2', '-i', report.input,
  '-vf', expression, '-fps_mode', 'vfr', '-q:v', '2', '-n', join(output, 'images', 'frame-%05d.jpg')],
{ windowsHide: true, timeout: 180000 });
const frames = [];
for (const [i, frame] of selected.entries()) {
  const name = `frame-${String(i + 1).padStart(5, '0')}.jpg`, bytes = await readFile(join(output, 'images', name));
  frames.push({ ...frame, name, bytes: bytes.length, sha256: hash(bytes) });
}
if (hash(await readFile(report.input)) !== before) throw Error('Source changed.');
await writeFile(join(output, 'frames.json'), JSON.stringify({ version: 1, source: report.input,
  sourceSha256: before, room: 'SALÓN', sourceBytes: report.bytes, encodedWidth: report.encodedWidth,
  encodedHeight: report.encodedHeight, rotation: report.rotation, displayWidth: report.displayWidth,
  displayHeight: report.displayHeight, decodedFrames: records.length, acceptedCandidates: records.length - Object.values(rejected).reduce((a,b)=>a+b,0),
  rejected, selected: frames, nativeResolutionPreserved: true, lensDistortionPreserved: true,
  duplicatesExcluded: 'Temporal near-duplicates not selected in each half-second; cross-view geometric checks occur in COLMAP.',
  geometricCoverageVerified: false }, null, 2));
console.log(JSON.stringify({ output, decoded: records.length, selected: frames.length, rejected,
  resolution: [report.displayWidth, report.displayHeight], originalPreserved: true }));

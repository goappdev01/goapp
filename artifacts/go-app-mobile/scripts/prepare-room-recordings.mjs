#!/usr/bin/env node
/** Multi-recording preparation. Native resolution; originals never changed; room exclusion is explicit. */
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const [inventoryArg, auditArg, outputArg] = process.argv.slice(2), availableOnly = process.argv.includes('--available');
if (!inventoryArg || !auditArg || !outputArg) throw Error('Usage: inventory audit-folder output-folder [--available]');
const inventory = JSON.parse(await readFile(resolve(inventoryArg), 'utf8')), audit = resolve(auditArg), output = resolve(outputArg);
if (inventory.spaceId !== '5111d445-783c-44e4-be07-0360014ae4af' || inventory.allHashesVerified !== true) throw Error('Unverified room inventory.');
const hash = data => createHash('sha256').update(data).digest('hex');
const ffmpeg = join(process.env.GO_VIDEO_TOOLS_DIR, 'ffmpeg.exe');
const excluded = { 'mx5juind-qlnqtv4m4z': 'Bathroom confirmed visually at 0,2,…,24 seconds. Preserve original; never mix into SALÓN.' };
const processed = [], awaiting = [];
const balanced = values => values.length === 1 ? values[0]
  : `(${balanced(values.slice(0, Math.floor(values.length / 2)))}+${balanced(values.slice(Math.floor(values.length / 2)))})`;
await mkdir(join(output, 'images'), { recursive: true });
for (const [index, video] of inventory.videos.entries()) {
  if (excluded[video.id]) continue;
  const reportFolder = join(audit, `video-${index + 1}`), receipt = join(output, `${video.id}.frames.json`);
  try { const ready = JSON.parse(await readFile(receipt, 'utf8'));
    if (ready.sourceSha256 !== video.sha256) throw Error('Prior preparation belongs to another original.');
    processed.push(ready); continue;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  let report;
  try { report = JSON.parse(await readFile(join(reportFolder, 'summary.json'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; awaiting.push(video.id); continue; }
  if (report.inputHash !== video.sha256 || hash(await readFile(video.file)) !== video.sha256 || report.decodeErrors
    || report.decodedFrames !== Number(video.frames)) throw Error('Original or full-decode audit mismatch.');
  const records = (await readFile(join(reportFolder, 'frames.csv'), 'utf8')).trim().split(/\r?\n/).slice(1).map(line => {
    const [frame, time, , reason, light, detail] = line.split(',');
    return { index: Number(frame), time: Number(time), reason, light: Number(light), detail: Number(detail) };
  });
  const windows = new Map(), rejects = {};
  for (const frame of records) {
    if (frame.reason) { rejects[frame.reason] = (rejects[frame.reason] || 0) + 1; continue; }
    const key = Math.floor(frame.time / 1.5), previous = windows.get(key);
    if (!previous || frame.detail > previous.detail) windows.set(key, frame);
  }
  const selected = [...windows.values()].sort((a,b)=>a.index-b.index);
  if (selected.length < 2) throw Error('Insufficient verified images in ' + video.id);
  const directory = join(output, 'images', video.id); await mkdir(directory, { recursive: true });
  const expression = `select='${balanced(selected.map(frame => `eq(n,${frame.index})`))}'`;
  execFileSync(ffmpeg, ['-hide_banner','-loglevel','error','-nostdin','-threads','1','-filter_threads','1','-i',video.file,
    '-vf',expression,'-fps_mode','vfr','-q:v','2','-n',join(directory,'frame-%05d.jpg')], { windowsHide: true, timeout: 240000 });
  const frames = [];
  for (const [i, frame] of selected.entries()) {
    const name = `${video.id}/frame-${String(i+1).padStart(5,'0')}.jpg`, bytes = await readFile(join(output,'images',name));
    frames.push({ ...frame, name, sha256: hash(bytes), bytes: bytes.length });
  }
  if (hash(await readFile(video.file)) !== video.sha256) throw Error('Original changed.');
  const ready = { room: 'SALÓN', sourceId: video.id, source: video.file, sourceSha256: video.sha256,
    decodedFrames: records.length, rejects, displayWidth: report.displayWidth, displayHeight: report.displayHeight,
    encodedWidth: report.encodedWidth, encodedHeight: report.encodedHeight, rotation: report.rotation,
    selected: frames, nativeResolutionPreserved: true, orientationAppliedOnceByDecoder: true };
  await writeFile(receipt, JSON.stringify(ready,null,2), { flag:'wx' }); processed.push(ready);
  console.log(JSON.stringify({ sourceId: video.id, selected: frames.length, dimensions: [report.displayWidth,report.displayHeight], rejects }));
}
const manifest = { version:1, room:'SALÓN', spaceId:inventory.spaceId, recordings:processed, excluded,
  awaitingAudits:awaiting, selected:processed.flatMap(record=>record.selected), nativeResolutionPreserved:true,
  calibrationVerified:false, reconstructionStarted:false };
await writeFile(join(output,'recordings.json'),JSON.stringify(manifest,null,2));
console.log(JSON.stringify({ preparedRecordings:processed.length, selected:manifest.selected.length, excludedRecordings:Object.keys(excluded), awaiting }));
if (awaiting.length && !availableOnly) process.exitCode=2;

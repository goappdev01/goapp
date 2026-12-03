#!/usr/bin/env node
/** Independent local reconstruction path. No provider key, network call or DB write.
 * Outputs are review-only; COLMAP does not establish metric scale or room alignment. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { colmapSteps, frameFilter, sourceIdentity } from './space-colmap-plan.mjs';

const [mode, videoArg, outputArg, denseFlag] = process.argv.slice(2);
const commands = ['ffmpeg', 'ffprobe', 'colmap'];
const binary = command => command === 'colmap' ? process.env.GO_COLMAP_PATH ?? command
  : process.env.GO_VIDEO_TOOLS_DIR ? join(process.env.GO_VIDEO_TOOLS_DIR, `${command}${process.platform === 'win32' ? '.exe' : ''}`) : command;
let colmapHelp = '';
const available = Object.fromEntries(commands.map(command => {
  const check = spawnSync(binary(command), command === 'colmap' ? ['-h'] : ['-version'],
    { encoding: 'utf8', timeout: 10000, windowsHide: true });
  if (command === 'colmap') colmapHelp = `${check.stdout ?? ''}\n${check.stderr ?? ''}`;
  return [command, !check.error && check.status === 0];
}));
const gpu = spawnSync('nvidia-smi', ['--query-gpu=memory.total', '--format=csv,noheader,nounits'],
  { encoding: 'utf8', timeout: 10000, windowsHide: true });
const gpuMemoryMB = gpu.status === 0 ? Number(gpu.stdout.trim().split(/\s+/)[0]) : null;
const colmapVersion = colmapHelp.match(/COLMAP\s+([\d.]+)/)?.[1] ?? null;
const cpuOnlyBuild = /without GPU support/i.test(colmapHelp);
if (mode === '--check') {
  console.log(JSON.stringify({ available, readyForSparse: Object.values(available).every(Boolean),
    colmapVersion, cpuOnlyBuild, gpuMemoryMB, readyForDense: Object.values(available).every(Boolean)
      && !cpuOnlyBuild && gpuMemoryMB !== null && gpuMemoryMB >= 4096, calibratedMeters: false }));
  process.exit(0);
}
if (!['--run', '--prepare', '--plan'].includes(mode) || !videoArg || !outputArg || (denseFlag && denseFlag !== '--dense')) {
  console.error('Uso: --check | --plan|--prepare|--run <video.mp4> <directorio_salida> [--dense]');
  process.exit(2);
}
const video = resolve(videoArg), output = resolve(outputArg);
if (!existsSync(video) || !statSync(video).isFile() || !Object.values(available).every(Boolean)) {
  console.error('Falta el vídeo original o ffmpeg, ffprobe y colmap; no se ejecutó ninguna reconstrucción.');
  process.exit(2);
}
if (mode === '--run' && denseFlag === '--dense' && (cpuOnlyBuild || gpuMemoryMB === null || gpuMemoryMB < 4096)) {
  console.error('La malla densa y textura requieren una GPU compatible de al menos 4 GB; PC1 no se sobrecargó.');
  process.exit(2);
}
if (mode !== '--plan' && existsSync(output)) {
  console.error('El directorio de salida ya existe. Usa otro para preservar datos y checkpoints.');
  process.exit(2);
}
const probe = spawnSync(binary('ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
  'stream=codec_name,width,height:stream_tags=rotate:stream_side_data=rotation:format=duration,size',
  '-of', 'json', video], { encoding: 'utf8', timeout: 10000, windowsHide: true });
if (probe.status !== 0) {
  console.error('El vídeo necesita duración verificable de hasta 180 segundos.'); process.exit(2);
}
const hash = () => createHash('sha256').update(readFileSync(video)).digest('hex');
const source = sourceIdentity(JSON.parse(probe.stdout), hash());
const preparation = { provider: 'colmap-local', inputVideo: video, ...source, colmapVersion,
  cpuOnlyBuild, gpuMemoryMB, threads: 2, extractionFps: 2, calibratedMeters: false,
  alignmentVerified: false, paidOperations: false, reconstructionStarted: false,
  steps: colmapSteps({ output, version: colmapVersion }) };
if (mode === '--plan') { console.log(JSON.stringify(preparation, null, 2)); process.exit(0); }
for (const name of ['', 'images', 'sparse', 'dense']) mkdirSync(join(output, name), { recursive: true });
const manifestFile = join(output, 'manifest.json');
writeFileSync(manifestFile, JSON.stringify({ ...preparation, state: 'preparing' }, null, 2));
const steps = [
  ['ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-i', video, '-vf', frameFilter,
    '-q:v', '2', '-n', join(output, 'images', 'frame-%05d.jpg')]],
  ...(mode === '--prepare' ? [] : preparation.steps),
];
for (const [command, args] of steps) {
  const run = spawnSync(binary(command), args, { stdio: 'inherit', timeout: 600000, windowsHide: true });
  if (run.status !== 0) { console.error(`COLMAP se detuvo en ${command}; se conservó ${output}.`); process.exit(1); }
}
if (hash() !== source.sourceSha256) throw Error('El archivo original cambió durante la preparación.');
if (mode === '--prepare') {
  const frameCount = readdirSync(join(output, 'images')).filter(name => /^frame-\d+\.jpg$/.test(name)).length;
  writeFileSync(manifestFile, JSON.stringify({ ...preparation, state: 'frames_ready', frameCount,
    sourcePreserved: true }, null, 2));
  console.log(JSON.stringify({ state: 'frames_ready', output, frameCount,
    sourceSha256: source.sourceSha256, reconstructionStarted: false })); process.exit(0);
}
const sparse = join(output, 'sparse', '0');
if (!existsSync(sparse)) { console.error('No hubo poses suficientes para reconstruir.'); process.exit(1); }
const exportSparse = spawnSync(binary('colmap'), ['model_converter', '--input_path', sparse,
  '--output_path', join(output, 'sparse.ply'), '--output_type', 'PLY'],
{ stdio: 'inherit', timeout: 60000, windowsHide: true });
if (exportSparse.status !== 0) process.exit(1);
if (denseFlag === '--dense') {
  const denseSteps = [
    ['image_undistorter', '--image_path', join(output, 'images'), '--input_path', sparse,
      '--output_path', join(output, 'dense'), '--output_type', 'COLMAP'],
    ['patch_match_stereo', '--workspace_path', join(output, 'dense'), '--workspace_format', 'COLMAP',
      '--PatchMatchStereo.geom_consistency', 'true'],
    ['stereo_fusion', '--workspace_path', join(output, 'dense'), '--workspace_format', 'COLMAP',
      '--input_type', 'geometric', '--output_path', join(output, 'dense', 'fused.ply')],
    ['poisson_mesher', '--input_path', join(output, 'dense', 'fused.ply'),
      '--output_path', join(output, 'dense', 'mesh.ply')],
    ['mesh_texturer', '--workspace_path', join(output, 'dense'),
      '--input_path', join(output, 'dense', 'mesh.ply'),
      '--output_path', join(output, 'dense', 'textured')],
  ];
  for (const args of denseSteps) {
    const run = spawnSync(binary('colmap'), args, { stdio: 'inherit', timeout: 600000, windowsHide: true });
    if (run.status !== 0) { console.error(`Malla densa incompleta; se conservó ${output}.`); process.exit(1); }
  }
}
writeFileSync(join(output, 'manifest.json'), JSON.stringify({ ...preparation, provider: 'colmap-local',
  sourcePreserved: hash() === source.sourceSha256, reconstructionStarted: true,
  inputVideo: video, sparsePointCloud: 'sparse.ply', calibratedMeters: false,
  mesh: denseFlag === '--dense' ? 'dense/mesh.ply' : null,
  texturedModelDirectory: denseFlag === '--dense' ? 'dense/textured' : null,
  alignmentVerified: false,
  note: 'Poses, nube y malla/textura opcionales son resultados reales; no tienen escala métrica verificada ni se publican sin revisión.' }, null, 2));
console.log('Resultados locales guardados para revisión.');

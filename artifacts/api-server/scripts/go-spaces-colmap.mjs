#!/usr/bin/env node
/** Independent local reconstruction path. No provider key, network call or DB write.
 * Outputs are review-only; COLMAP does not establish metric scale or room alignment. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [mode, videoArg, outputArg, denseFlag] = process.argv.slice(2);
const commands = ['ffmpeg', 'ffprobe', 'colmap'];
const available = Object.fromEntries(commands.map(command => {
  const check = spawnSync(command, command === 'colmap' ? ['-h'] : ['-version'],
    { encoding: 'utf8', timeout: 10000, windowsHide: true });
  return [command, !check.error && check.status === 0];
}));
const gpu = spawnSync('nvidia-smi', ['--query-gpu=memory.total', '--format=csv,noheader,nounits'],
  { encoding: 'utf8', timeout: 10000, windowsHide: true });
const gpuMemoryMB = gpu.status === 0 ? Number(gpu.stdout.trim().split(/\s+/)[0]) : null;
if (mode === '--check') {
  console.log(JSON.stringify({ available, readyForSparse: Object.values(available).every(Boolean),
    gpuMemoryMB, readyForDense: Object.values(available).every(Boolean)
      && gpuMemoryMB !== null && gpuMemoryMB >= 4096, calibratedMeters: false }));
  process.exit(0);
}
if (mode !== '--run' || !videoArg || !outputArg || (denseFlag && denseFlag !== '--dense')) {
  console.error('Uso: node go-spaces-colmap.mjs --check | --run <video.mp4> <directorio_salida> [--dense]');
  process.exit(2);
}
const video = resolve(videoArg), output = resolve(outputArg);
if (!existsSync(video) || !statSync(video).isFile() || !Object.values(available).every(Boolean)) {
  console.error('Falta el vídeo original o ffmpeg, ffprobe y colmap; no se ejecutó ninguna reconstrucción.');
  process.exit(2);
}
if (denseFlag === '--dense' && (gpuMemoryMB === null || gpuMemoryMB < 4096)) {
  console.error('La malla densa y textura requieren una GPU compatible de al menos 4 GB; PC1 no se sobrecargó.');
  process.exit(2);
}
if (existsSync(output)) {
  console.error('El directorio de salida ya existe. Usa otro para preservar datos y checkpoints.');
  process.exit(2);
}
const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
  '-of', 'default=noprint_wrappers=1:nokey=1', video], { encoding: 'utf8', timeout: 10000, windowsHide: true });
const duration = Number(probe.stdout?.trim());
if (probe.status !== 0 || !Number.isFinite(duration) || duration <= 0 || duration > 180) {
  console.error('El vídeo necesita duración verificable de hasta 180 segundos.'); process.exit(2);
}
for (const name of ['', 'images', 'sparse', 'dense']) mkdirSync(join(output, name), { recursive: true });
const steps = [
  ['ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', video, '-vf', 'fps=2,scale=1280:-2',
    '-q:v', '2', join(output, 'images', 'frame-%05d.jpg')]],
  ['colmap', ['feature_extractor', '--database_path', join(output, 'database.db'),
    '--image_path', join(output, 'images'), '--ImageReader.single_camera', '1', '--SiftExtraction.use_gpu', '0']],
  ['colmap', ['sequential_matcher', '--database_path', join(output, 'database.db'),
    '--SiftMatching.use_gpu', '0']],
  ['colmap', ['mapper', '--database_path', join(output, 'database.db'),
    '--image_path', join(output, 'images'), '--output_path', join(output, 'sparse')]],
];
for (const [command, args] of steps) {
  const run = spawnSync(command, args, { stdio: 'inherit', timeout: 3600000, windowsHide: true });
  if (run.status !== 0) { console.error(`COLMAP se detuvo en ${command}; se conservó ${output}.`); process.exit(1); }
}
const sparse = join(output, 'sparse', '0');
if (!existsSync(sparse)) { console.error('No hubo poses suficientes para reconstruir.'); process.exit(1); }
const exportSparse = spawnSync('colmap', ['model_converter', '--input_path', sparse,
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
    const run = spawnSync('colmap', args, { stdio: 'inherit', timeout: 7200000, windowsHide: true });
    if (run.status !== 0) { console.error(`Malla densa incompleta; se conservó ${output}.`); process.exit(1); }
  }
}
writeFileSync(join(output, 'manifest.json'), JSON.stringify({ provider: 'colmap-local',
  inputVideo: video, sparsePointCloud: 'sparse.ply', calibratedMeters: false,
  mesh: denseFlag === '--dense' ? 'dense/mesh.ply' : null,
  texturedModelDirectory: denseFlag === '--dense' ? 'dense/textured' : null,
  alignmentVerified: false,
  note: 'Poses, nube y malla/textura opcionales son resultados reales; no tienen escala métrica verificada ni se publican sin revisión.' }, null, 2));
console.log('Resultados locales guardados para revisión.');

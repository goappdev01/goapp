import { join } from 'node:path';

export const frameFilter = 'fps=2,scale=1280:1280:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1';
export function sourceIdentity(probe, hash) {
  const stream = probe.streams?.[0], duration = Number(probe.format?.duration);
  if (!stream || !Number.isFinite(duration) || duration <= 0 || duration > 180
    || !Number.isInteger(stream.width) || !Number.isInteger(stream.height)
    || stream.width < 1 || stream.height < 1) throw Error('Vídeo sin duración o dimensiones verificables.');
  const rotation = Number(stream.side_data_list?.find(data => Number.isFinite(data.rotation))?.rotation ?? stream.tags?.rotate ?? 0);
  const rotated = Math.abs(rotation) % 180 === 90;
  return { sourceSha256: hash, bytes: Number(probe.format.size), durationSeconds: duration,
    encodedWidth: stream.width, encodedHeight: stream.height, rotation,
    displayWidth: rotated ? stream.height : stream.width, displayHeight: rotated ? stream.width : stream.height };
}
export function colmapSteps({ output, version }) {
  if (!/^\d+\.\d+/.test(version ?? '')) throw Error('Versión COLMAP desconocida; no se adivinan opciones.');
  const modern = Number(version.split('.')[0]) >= 4;
  const database = join(output, 'database.db'), images = join(output, 'images');
  return [
    ['colmap', ['feature_extractor', '--database_path', database, '--image_path', images,
      '--ImageReader.single_camera', '1', `--${modern ? 'FeatureExtraction' : 'SiftExtraction'}.use_gpu`, '0',
      `--${modern ? 'FeatureExtraction' : 'SiftExtraction'}.num_threads`, '2']],
    ['colmap', ['sequential_matcher', '--database_path', database,
      `--${modern ? 'FeatureMatching' : 'SiftMatching'}.use_gpu`, '0',
      `--${modern ? 'FeatureMatching' : 'SiftMatching'}.num_threads`, '2']],
    ['colmap', ['mapper', '--database_path', database, '--image_path', images,
      '--output_path', join(output, 'sparse'), '--Mapper.num_threads', '2']],
  ];
}

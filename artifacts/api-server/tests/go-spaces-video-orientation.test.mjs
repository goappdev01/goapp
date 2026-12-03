import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('capture dimensions normalize portrait and both landscape display matrices without cropping', async () => {
  const result = await build({ entryPoints: ['src/lib/spaceVideoOrientation.ts'],
    bundle: true, write: false, platform: 'node', format: 'esm' });
  const source = result.outputFiles[0].text;
  const helper = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

  assert.deepEqual(helper.displayVideoDimensions(1920, 1080, 90), { width: 1080, height: 1920 });
  assert.deepEqual(helper.displayVideoDimensions(1920, 1080, -90), { width: 1080, height: 1920 });
  assert.deepEqual(helper.displayVideoDimensions(1080, 1920, 180), { width: 1080, height: 1920 });
  assert.deepEqual(helper.fitVideoToKiriEnvelope(1080, 1920), { width: 606, height: 1080 });
  assert.deepEqual(helper.fitVideoToKiriEnvelope(3840, 2160), { width: 1920, height: 1080 });
  assert.deepEqual(helper.fitVideoToKiriEnvelope(1920, 1080), { width: 1920, height: 1080 });
  assert.equal(helper.isWithinKiriEnvelope(606, 1080), true);
  assert.equal(helper.isSupportedSourceResolution(2160, 3840), true);
  assert.equal(helper.isSupportedSourceResolution(7680, 4320), false);
});

let ffmpegAvailable = false;
try {
  execFileSync('ffmpeg', ['-version'], { stdio: 'ignore', windowsHide: true });
  execFileSync('ffprobe', ['-version'], { stdio: 'ignore', windowsHide: true });
  ffmpegAvailable = true;
} catch { /* The pure dimension test still runs where the encoder is not installed. */ }

test('real encoder preserves upright pixels, duration and original bytes for portrait and both landscapes',
  { skip: !ffmpegAvailable }, async () => {
    const result = await build({ entryPoints: ['src/lib/spaceVideoPrepare.ts'],
      bundle: true, write: false, platform: 'node', format: 'esm' });
    const { inspectKiriVideo, prepareKiriVideo } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
    const folder = await mkdtemp(join(tmpdir(), 'go-orientation-test-'));
    const encode = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args],
      { windowsHide: true, timeout: 30_000 });
    const probe = (path) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams',
      '-show_format', '-of', 'json', path], { windowsHide: true, encoding: 'utf8' }));
    // Four different corners reveal both inversion and mirroring, unlike symmetric test patterns.
    const colors = 'drawbox=x=0:y=0:w=iw/2:h=ih/2:color=red:t=fill,'
      + 'drawbox=x=iw/2:y=0:w=iw/2:h=ih/2:color=green:t=fill,'
      + 'drawbox=x=0:y=ih/2:w=iw/2:h=ih/2:color=blue:t=fill,'
      + 'drawbox=x=iw/2:y=ih/2:w=iw/2:h=ih/2:color=yellow:t=fill';
    const pixels = (path, autorotate = true) => encode([
      ...(autorotate ? [] : ['-noautorotate']), '-i', path, '-frames:v', '1',
      '-vf', 'scale=4:4:flags=neighbor', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1']);
    try {
      const base = join(folder, 'base.mp4');
      encode(['-f', 'lavfi', '-i', 'color=black:s=1280x720:r=5:d=1', '-vf', colors,
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-y', base]);
      for (const [label, rotation, width, height] of [
        ['landscape-left', 0, 1280, 720], ['portrait', 90, 606, 1080],
        ['portrait-opposite-matrix', -90, 606, 1080], ['landscape-right', 180, 1280, 720],
      ]) {
        const input = join(folder, `${label}.mp4`), output = join(folder, `${label}-prepared.mp4`);
        // Modern FFmpeg uses an input option; older deployed versions use the rotate tag.
        const supportsDisplayRotation = execFileSync('ffmpeg', ['-hide_banner', '-h', 'full'],
          { windowsHide: true, encoding: 'utf8', maxBuffer: 8_000_000 }).includes('-display_rotation');
        encode(supportsDisplayRotation
          ? ['-display_rotation', String(rotation), '-i', base, '-c', 'copy', '-y', input]
          : ['-i', base, '-c', 'copy', '-metadata:s:v:0', `rotate=${rotation}`, '-y', input]);
        const fixtureRotation = probe(input).streams[0].side_data_list?.find(item => 'rotation' in item)?.rotation ?? 0;
        assert.equal((fixtureRotation + 360) % 360, (rotation + 360) % 360, `${label}: fixture display matrix`);
        const source = await readFile(input), original = Buffer.from(source);
        const inspected = await inspectKiriVideo(source, 'video/mp4');
        assert.deepEqual({ width: inspected.width, height: inspected.height }, { width, height }, label);
        assert.equal(inspected.sourceWidth, 1280, `${label}: encoded width is retained`);
        assert.equal(inspected.sourceHeight, 720, `${label}: encoded height is retained`);
        assert.equal(inspected.sourceRotation, (rotation + 360) % 360, `${label}: source rotation is retained`);
        const prepared = await prepareKiriVideo(source, 'video/mp4');
        await writeFile(output, prepared.bytes);
        const details = probe(output);
        assert.deepEqual({ width: prepared.width, height: prepared.height }, { width, height }, label);
        assert.equal(details.streams[0].codec_name, 'h264', label);
        assert.equal(details.streams[0].side_data_list?.find(item => 'rotation' in item)?.rotation ?? 0, 0, label);
        assert.ok(Math.abs(Number(details.format.duration) - 1) < 0.1, label);
        assert.ok(prepared.bytes.length < 40_000_000, label);
        assert.deepEqual(await readFile(input), original, `${label}: source file untouched`);
        assert.deepEqual(source, original, `${label}: source buffer untouched`);
        const expected = pixels(input), actual = pixels(output, false);
        assert.equal(actual.length, expected.length);
        for (let i = 0; i < actual.length; i++)
          assert.ok(Math.abs(actual[i] - expected[i]) < 12, `${label}: corner channel ${i}`);
      }
    } finally { await rm(folder, { recursive: true, force: true }); }
  });

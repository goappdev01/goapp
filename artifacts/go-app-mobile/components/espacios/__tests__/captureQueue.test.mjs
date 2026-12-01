import test from 'node:test';
import assert from 'node:assert/strict';
import { captureQueueKey, captureVideoMime, pendingCaptureItems, validCaptureItem } from '../spaceCaptureQueue.ts';

const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const spaceA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const spaceB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const media = { id: 'capture-1', kind: 'video', phase: null, mimeType: 'video/quicktime',
  bytes: 12345, fileKey: `go-espacios-demo/${owner}/capture-1.mov`,
  name: 'iPhone.mov', createdAt: '2026-11-30T10:00:00Z' };

test('a real five-part Supabase UUID keys the queue by account and space', () => {
  assert.equal(captureQueueKey(owner, spaceA), `go_espacios_capture_pending_v1:${owner}:${spaceA}`);
  assert.notEqual(captureQueueKey(owner, spaceA), captureQueueKey(owner, spaceB));
  assert.notEqual(captureQueueKey(owner, spaceA), captureQueueKey(other, spaceA));
  assert.equal(captureQueueKey(owner, 'aaaaaaaa-aaaa-4aaa-aaaaaaaaaaaa'), null);
});

test('MOV capture survives reload and upload reconciliation only for its account', () => {
  assert.equal(captureVideoMime(undefined, 'grabacion.MOV'), 'video/quicktime');
  assert.equal(captureVideoMime('video/mp4', 'grabacion.mov'), 'video/quicktime');
  assert.equal(captureVideoMime('application/octet-stream', 'grabacion.mov'), 'video/quicktime');
  assert.equal(captureVideoMime('video/x-m4v', 'grabacion.m4v'), 'video/mp4');
  assert.equal(validCaptureItem(owner, media), true);
  assert.equal(validCaptureItem(other, media), false);
  assert.deepEqual(pendingCaptureItems([media], []), [media]);
  assert.deepEqual(pendingCaptureItems([media], [media]), []);
  assert.equal(validCaptureItem(owner, { ...media, bytes: 84_700_000 }), true);
  assert.equal(validCaptureItem(owner, { ...media, bytes: 120_000_001 }), false);
});

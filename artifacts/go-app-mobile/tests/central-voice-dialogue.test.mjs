import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCentralVoiceDialogue } from '../lib/centralVoiceDialogue.ts';

const tick = () => new Promise(setImmediate);

function fixture(overrides = {}) {
  const events = [], captures = [], readings = [], states = [];
  const dialogue = createCentralVoiceDialogue({
    recognizer: () => ({
      async start(callbacks) {
        captures.push(callbacks);
        events.push('mic:open');
        callbacks.started();
      },
      abort() { events.push('mic:abort'); },
    }),
    async prepare() { events.push('consent'); },
    async stopPlayback() { events.push('audio:stopped'); },
    async respond(text) { events.push(['respond', text]); return { answer: 'Respuesta a ' + text }; },
    speak(answer) {
      events.push(['speak', answer]);
      return new Promise(resolve => readings.push(resolve));
    },
    cancel() { events.push('cancel'); },
    isVisible: () => true,
    onState: state => states.push(state),
    ...overrides,
  });
  return { dialogue, events, captures, readings, states, get state() { return states.at(-1); } };
}

test('one press drives two complete turns using only final speech and real playback completion', async t => {
  const f = fixture();
  t.after(() => f.dialogue.stop());
  f.dialogue.start();
  f.dialogue.start();
  await tick();
  assert.equal(f.captures.length, 1);
  assert.deepEqual(f.events.slice(0, 4), ['cancel','audio:stopped','consent','mic:open']);
  f.captures[0].partial('Una');
  assert.equal(f.state.text, 'Una');
  assert.equal(f.events.some(event => event[0] === 'respond'), false);
  f.captures[0].ended(' Una consulta ');
  f.captures[0].ended('Duplicado');
  await tick();
  assert.equal(f.state.phase, 'speaking');
  assert.equal(f.captures.length, 1);
  f.readings[0](true);
  await tick();
  assert.equal(f.captures.length, 2);
  assert.deepEqual(f.events.slice(-2), ['audio:stopped','mic:open']);
  f.captures[0].ended('Resultado tardío');
  f.captures[1].ended('Otra consulta');
  await tick();
  assert.deepEqual(f.events.filter(event => event[0] === 'respond'), [
    ['respond','Una consulta'], ['respond','Otra consulta'],
  ]);
  assert.equal(f.events.filter(event => event === 'consent').length, 1);
  f.dialogue.stop();
  f.readings[1](true);
  await tick();
  assert.equal(f.state.phase, 'idle');
  assert.equal(f.captures.length, 2);
});

test('interruption waits for playback to stop before reopening the mic and ignores the old completion', async t => {
  let stopAudio, stops = 0;
  const f = fixture({ stopPlayback: () => ++stops === 1 ? undefined : new Promise(resolve => stopAudio = resolve) });
  t.after(() => f.dialogue.stop());
  f.dialogue.start();
  await tick();
  f.captures[0].ended('Hola');
  await tick();
  f.dialogue.interrupt();
  f.readings[0](true);
  await tick();
  assert.equal(f.captures.length, 1);
  assert.equal(f.state.phase, 'preparing');
  stopAudio();
  await tick();
  assert.equal(f.captures.length, 2);
  assert.equal(f.state.phase, 'listening');
});

test('end while waiting for permission or the central reply prevents playback and mic restart', async t => {
  let approve, reply;
  const f = fixture({
    prepare: () => new Promise(resolve => approve = resolve),
    respond: () => new Promise(resolve => reply = resolve),
  });
  t.after(() => f.dialogue.stop());
  f.dialogue.start();
  await tick();
  f.dialogue.stop();
  approve();
  await tick();
  assert.equal(f.captures.length, 0);
  f.dialogue.start();
  await tick();
  approve();
  await tick();
  f.captures[0].ended('No debe leerse');
  f.dialogue.stop();
  reply({answer:'Respuesta tardía'});
  await tick();
  assert.equal(f.state.phase, 'idle');
  assert.equal(f.readings.length, 0);
  assert.equal(f.captures.length, 1);
});

test('silence, failed capture, failed reply and failed playback safely end the dialogue', async t => {
  const silent = fixture(), failed = fixture(), rejected = fixture({ respond:async () => { throw Error('failed'); } }), audio = fixture();
  t.after(() => [silent,failed,rejected,audio].forEach(f => f.dialogue.stop()));
  for (const f of [silent,failed,rejected,audio]) f.dialogue.start();
  await tick();
  silent.captures[0].partial('Parcial sin final');
  silent.captures[0].ended('');
  failed.captures[0].failed('Permiso denegado.');
  rejected.captures[0].ended('Recupera esta frase');
  audio.captures[0].ended('Respuesta sin audio');
  await tick();
  audio.readings[0](false);
  await tick();
  for (const f of [silent,failed,rejected,audio]) {
    assert.equal(f.captures.length, 1);
    assert.equal(f.state.phase, 'idle');
    assert.ok(f.state.error);
  }
  assert.equal(silent.events.some(event => event[0] === 'respond'), false);
  assert.equal(rejected.state.draft, 'Recupera esta frase');
});

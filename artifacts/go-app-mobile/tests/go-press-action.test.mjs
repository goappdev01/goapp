import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runGoPressAction } from '../components/ui/goPressAction.ts';

test('a pending action acknowledges the press and cannot run twice', async () => {
  const flight = { current: false }, states = [];
  let finish, calls = 0;
  const action = () => { calls++; return new Promise(resolve => { finish = resolve; }); };
  assert.equal(runGoPressAction(flight, action, state => states.push(state), () => {}), true);
  assert.equal(flight.current, true);
  assert.equal(runGoPressAction(flight, action, state => states.push(state), () => {}), false);
  assert.equal(calls, 1);
  assert.deepEqual(states, [true]);
  finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(flight.current, false);
  assert.deepEqual(states, [true, false]);
  assert.equal(runGoPressAction(flight, () => { calls++; }, () => {}, () => {}), true);
  assert.equal(calls, 2);
});

test('a rejected action reports the error and releases its control for a safe retry', async () => {
  const flight = { current: false }, states = [], errors = [];
  runGoPressAction(flight, () => Promise.reject(new Error('fallo')),
    state => states.push(state), error => errors.push(error.message));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(errors, ['fallo']);
  assert.deepEqual(states, [true, false]);
  assert.equal(flight.current, false);
});

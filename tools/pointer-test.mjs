// Checks web/pointer.js with a fake element (no browser, no real pointer lock).   node tools/pointer-test.mjs
import assert from 'node:assert/strict';
import { requestRawPointerLock } from '../web/pointer.js';

// an element whose requestPointerLock answers from a list, one answer for each call: 'ok', 'nothing' (an old browser), or the name of the error it throws
function fake(...answers) {
  const calls = [];
  return {
    calls,
    requestPointerLock(...args) {
      calls.push(args);
      const answer = answers[calls.length - 1] ?? 'ok';
      if (answer === 'ok') return Promise.resolve('locked');
      if (answer === 'nothing') return undefined;
      return Promise.reject(Object.assign(new Error(answer), { name: answer }));
    },
  };
}
const tests = {
  'asks for raw movement first': async () => {
    const el = fake('ok');
    assert.equal(await requestRawPointerLock(el), 'locked');
    assert.deepEqual(el.calls, [[{ unadjustedMovement: true }]]);
  },
  'with raw movement off it asks the ordinary lock, said so, once, and passes on a refusal as it is': async () => {
    const el = fake('ok');
    assert.equal(await requestRawPointerLock(el, undefined, false), 'locked');
    assert.deepEqual(el.calls, [[{ unadjustedMovement: false }]]);
    const refused = fake('SecurityError');
    await assert.rejects(requestRawPointerLock(refused, undefined, false), (e) => e.name === 'SecurityError');
    assert.equal(refused.calls.length, 1);
    // a caller's own function asks for the lock, and it is given the same
    const asked = [];
    await requestRawPointerLock(el, (...args) => { asked.push(args); return Promise.resolve('locked'); }, false);
    assert.deepEqual(asked, [[{ unadjustedMovement: false }]]);
  },
  'asks the ordinary way when raw movement is not supported': async () => {
    const el = fake('NotSupportedError', 'ok');
    assert.equal(await requestRawPointerLock(el), 'locked');
    assert.deepEqual(el.calls, [[{ unadjustedMovement: true }], []]);
  },
  'passes on another refusal as it is, without asking again': async () => {
    for (const name of ['SecurityError', 'InvalidStateError', 'WrongDocumentError']) {
      const el = fake(name);
      await assert.rejects(requestRawPointerLock(el), (e) => e.name === name);
      assert.equal(el.calls.length, 1, name);
    }
  },
  'tells it when the ordinary request is refused too': async () => {
    const el = fake('NotSupportedError', 'SecurityError');
    await assert.rejects(requestRawPointerLock(el), (e) => e.name === 'SecurityError');
    assert.equal(el.calls.length, 2);
  },
  'an old browser that answers with nothing is fine': async () => {
    const el = fake('nothing');
    assert.equal(await requestRawPointerLock(el), undefined);
    assert.equal(el.calls.length, 1);
  },
  'a refusal that is not an error object is passed on': async () => {
    const el = { requestPointerLock: () => Promise.reject(undefined) };
    await assert.rejects(requestRawPointerLock(el), (e) => e === undefined);
  },
  'an element without pointer lock fails, to be told in the log': async () => {
    await assert.rejects(requestRawPointerLock({}), TypeError);
  },
  // (capture.js puts a function of its own on the canvas, which asks the browser's: this is how the lock it makes is raw as well)
  'asks through the function it is given, raw first and the ordinary way after, and not through the element\'s own': async () => {
    const seen = [], el = fake();
    const request = (...args) => {
      seen.push(args);
      return seen.length === 1 ? Promise.reject(Object.assign(new Error('x'), { name: 'NotSupportedError' })) : Promise.resolve('locked');
    };
    assert.equal(await requestRawPointerLock(el, request), 'locked');
    assert.deepEqual(seen, [[{ unadjustedMovement: true }], []]);
    assert.deepEqual(el.calls, []);
  },
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

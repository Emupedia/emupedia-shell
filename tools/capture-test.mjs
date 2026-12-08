// Checks web/capture.js (the Capture mouse button and the Capture mouse on click setting of a game that has its own canvas, and so locks the pointer itself) with fakes, no browser.
//   node tools/capture-test.mjs
import assert from 'node:assert/strict';
import { createNativeCapture } from '../web/capture.js';

// an element with a record of its listeners and of the attributes set on it
function listening() {
  const listeners = {};
  return {
    listeners,
    attrs: {},
    setAttribute(name, value) { this.attrs[name] = value; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    fire(type, e = {}) { for (const fn of listeners[type] || []) fn(e); },
  };
}

// the game's canvas, whose requestPointerLock answers from a list, one answer for each call that reaches the browser: 'ok', 'nothing' (an old browser) or the name of the error it throws.
// What was kept (prefs) and logged (log) is recorded
function setup({ kept = null, answers = [] } = {}) {
  const calls = [], logs = [], stored = new Map(kept === null ? [] : [['autocapture', kept]]);
  const doc = Object.assign(listening(), { pointerLockElement: null, exits: 0, exitPointerLock() { this.exits++; this.pointerLockElement = null; } });
  const canvas = Object.assign(listening(), {
    ownerDocument: doc,
    focused: 0,
    focus() { this.focused++; },
    requestPointerLock(...args) {
      calls.push(args);
      const answer = answers[calls.length - 1] ?? 'ok';
      if (answer === 'ok') return Promise.resolve('locked');
      if (answer === 'nothing') return undefined;
      return Promise.reject(Object.assign(new Error(answer), { name: answer }));
    },
  });
  const capture = listening(), autocapture = listening();
  const core = {
    el: { canvas, capture, autocapture },
    prefs: { get: (key, fallback) => (stored.has(key) ? stored.get(key) : fallback), set: (key, value) => stored.set(key, value) },
    log: (message, bad) => logs.push([message, bad]),
    toggle: (button, on) => { button.setAttribute('aria-pressed', String(on)); return on; },
  };
  createNativeCapture(core);
  return { canvas, capture, autocapture, doc, calls, logs, stored };
}
const RAW = [{ unadjustedMovement: true }];
const later = () => new Promise((resolve) => setTimeout(resolve, 0));

const tests = {
  'a request of the game reaches the browser with raw movement while Capture mouse on click is on, as it is until it is turned off': async () => {
    const t = setup();
    assert.equal(await t.canvas.requestPointerLock(), 'locked');
    assert.deepEqual(t.calls, [RAW]);
    assert.equal(t.autocapture.attrs['aria-pressed'], 'true');
  },
  'raw movement is asked for first, and the ordinary lock follows where the browser cannot give it': async () => {
    const t = setup({ answers: ['NotSupportedError', 'ok'] });
    assert.equal(await t.canvas.requestPointerLock(), 'locked');
    assert.deepEqual(t.calls, [RAW, []]);
  },
  'another refusal reaches the game as it is': async () => {
    const t = setup({ answers: ['SecurityError'] });
    await assert.rejects(t.canvas.requestPointerLock(), (e) => e.name === 'SecurityError');
    assert.equal(t.calls.length, 1);
  },
  'with Capture mouse on click off a request of the game goes nowhere, and is not an error': async () => {
    const t = setup({ kept: '0' });
    assert.equal(t.autocapture.attrs['aria-pressed'], 'false');
    await t.canvas.requestPointerLock();
    assert.deepEqual(t.calls, []);
  },
  'the Capture mouse button locks the pointer with raw movement though the setting is off, and the next request of the game is held back again': async () => {
    const t = setup({ kept: '0' });
    t.capture.fire('click');
    assert.deepEqual(t.calls, [RAW]);
    assert.equal(t.canvas.focused, 1);                                  // (the keyboard is the game's)
    await t.canvas.requestPointerLock();
    assert.equal(t.calls.length, 1);
  },
  'the button lets go of the lock when the canvas has it': () => {
    const t = setup();
    t.doc.pointerLockElement = t.canvas;
    t.capture.fire('click');
    assert.equal(t.doc.exits, 1);
    assert.deepEqual(t.calls, []);
  },
  'the button shows the lock however it was made, and not another element\'s': () => {
    const t = setup();
    t.doc.pointerLockElement = t.canvas;
    t.doc.fire('pointerlockchange');
    assert.equal(t.capture.attrs['aria-pressed'], 'true');
    t.doc.pointerLockElement = {};
    t.doc.fire('pointerlockchange');
    assert.equal(t.capture.attrs['aria-pressed'], 'false');
  },
  'the setting is switched by its button, kept under autocapture, and read again from what was kept': () => {
    const t = setup();
    t.autocapture.fire('click');
    assert.equal(t.stored.get('autocapture'), '0');
    assert.equal(t.autocapture.attrs['aria-pressed'], 'false');
    t.autocapture.fire('click');
    assert.equal(t.stored.get('autocapture'), '1');
    assert.equal(t.autocapture.attrs['aria-pressed'], 'true');
    assert.equal(t.canvas.focused, 2);
    assert.equal(setup({ kept: '1' }).autocapture.attrs['aria-pressed'], 'true');
  },
  'a request that the browser refuses for the button is logged as a problem, and the button does not stay pressed': async () => {
    const t = setup({ answers: ['SecurityError'] });
    t.capture.fire('click');
    await later();
    assert.equal(t.logs.length, 1);
    assert.equal(t.logs[0][1], true);
    assert.match(t.logs[0][0], /mouse capture unavailable/);
    assert.equal(t.capture.attrs['aria-pressed'], 'false');
  },
  'a browser that answers with nothing is not an error for the button': async () => {
    const t = setup({ answers: ['nothing'] });
    t.capture.fire('click');
    await later();
    assert.deepEqual(t.logs, []);
  },
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

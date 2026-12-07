// Checks web/sdl/pointer.js (the page's pointer lock requests ask for unadjusted movement) with fakes, no browser.   node tools/sdl-pointer-test.mjs
import assert from 'node:assert/strict';
import { requestRawMouseMovement } from '../web/sdl/pointer.js';

// What the browser has: requestPointerLock(options) on an element, answered with a promise (or, in older browsers, with nothing).  outcome(options) says what it comes to.
function fakeElement(outcome = () => Promise.resolve()) {
  const calls = [];
  class Element {
    requestPointerLock(...args) { calls.push({ self: this, args }); return outcome(args[0]); }
  }
  return { Element, calls };
}
const notSupported = () => Object.assign(new Error('unadjusted movement is not supported here'), { name: 'NotSupportedError' });

const tests = {
  'the lock is asked for with unadjusted movement, on the element it was asked on': async () => {
    const { Element, calls } = fakeElement();
    requestRawMouseMovement(Element);
    const canvas = new Element();
    await canvas.requestPointerLock();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].self, canvas);
    assert.deepEqual(calls[0].args, [{ unadjustedMovement: true }]);
  },
  'options the caller passes are kept': async () => {
    const { Element, calls } = fakeElement();
    requestRawMouseMovement(Element);
    await new Element().requestPointerLock({ somethingElse: 1 });
    assert.deepEqual(calls[0].args, [{ unadjustedMovement: true, somethingElse: 1 }]);
  },
  'a platform without unadjusted movement gets the ordinary lock': async () => {
    const { Element, calls } = fakeElement((options) => (options?.unadjustedMovement ? Promise.reject(notSupported()) : Promise.resolve('locked')));
    requestRawMouseMovement(Element);
    assert.equal(await new Element().requestPointerLock(), 'locked');
    assert.deepEqual(calls.map((call) => call.args), [[{ unadjustedMovement: true }], []]);
  },
  'any other refusal is passed on and not asked again': async () => {
    const refusal = Object.assign(new Error('not allowed'), { name: 'SecurityError' });
    const { Element, calls } = fakeElement(() => Promise.reject(refusal));
    requestRawMouseMovement(Element);
    await assert.rejects(new Element().requestPointerLock(), (error) => error === refusal);
    assert.equal(calls.length, 1);
  },
  'a browser that answers with nothing is no problem': () => {
    const { Element, calls } = fakeElement(() => undefined);
    requestRawMouseMovement(Element);
    assert.equal(new Element().requestPointerLock(), undefined);
    assert.equal(calls.length, 1);
  },
  'asking for the change twice does not change the request twice': async () => {
    const { Element, calls } = fakeElement();
    requestRawMouseMovement(Element);
    requestRawMouseMovement(Element);
    await new Element().requestPointerLock();
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].args, [{ unadjustedMovement: true }]);
  },
  'a browser without pointer lock is no reason to fail': () => {
    assert.doesNotThrow(() => requestRawMouseMovement(undefined));
    assert.doesNotThrow(() => requestRawMouseMovement(class {}));
  },
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

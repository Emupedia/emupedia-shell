// Checks web/picture-size.js (the size a game that draws its own canvas is asked to draw at, from the frame's box and the Picture size choice) with plain numbers, no
// browser.   node tools/picture-size-test.mjs
import assert from 'node:assert/strict';
import { PICTURE_DIVISORS, divisorOf, pictureSize } from '../web/picture-size.js';

const tests = {
  'the divisors are Full, Half, Third and Quarter': () => {
    assert.deepEqual(PICTURE_DIVISORS, [1, 2, 3, 4]);
  },
  'a third of a 1920x1080 box is 640x360': () => {
    assert.deepEqual(pictureSize({ width: 1920, height: 1080, divisor: 3 }), { width: 640, height: 360 });
  },
  'the device pixel ratio is in the size, and a half pixel rounds up': () => {
    assert.deepEqual(pictureSize({ width: 1264, height: 625, dpr: 1.5, divisor: 2 }), { width: 948, height: 469 });
  },
  'a quarter of an ultrawide box keeps its shape': () => {
    assert.deepEqual(pictureSize({ width: 2560, height: 1080, divisor: 4 }), { width: 640, height: 270 });
  },
  'the size is never less than one pixel': () => {
    assert.deepEqual(pictureSize({ width: 1, height: 1, divisor: 4 }), { width: 1, height: 1 });
    assert.deepEqual(pictureSize({ width: 0, height: 0 }), { width: 1, height: 1 });
  },
  'with no divisor and no ratio the size is the box': () => {
    assert.deepEqual(pictureSize({ width: 1264, height: 625 }), { width: 1264, height: 625 });
  },
  'a divisor is a number or a string that is one of the four, anything else is Full': () => {
    assert.equal(divisorOf('3'), 3);
    assert.equal(divisorOf(2), 2);
    for (const bad of ['7', 'abc', undefined, null, 0, 5, 2.5, NaN, '']) assert.equal(divisorOf(bad), 1, String(bad));
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

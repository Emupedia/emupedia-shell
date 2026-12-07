// Checks web/picture-size.js (the size a game that draws its own canvas is asked to draw at, from the frame's box and the Picture size choice) with plain numbers, no
// browser.   node tools/picture-size-test.mjs
import assert from 'node:assert/strict';
import { PICTURE_DIVISORS, divisorOf, pictureSize, watchPixelRatio } from '../web/picture-size.js';

// a window with a matchMedia that records the queries asked for and lets the test say that one of them changed
function fakeWindow(ratio) {
  const win = {
    devicePixelRatio: ratio,
    queries: [],
    matchMedia(query) {
      const list = { query, listeners: new Set(), addEventListener: (type, fn) => list.listeners.add(fn), removeEventListener: (type, fn) => list.listeners.delete(fn) };
      win.queries.push(list);
      return list;
    },
    // the ratio changes: the query asked for the old one reports it, as the browser does
    move(ratio) { win.devicePixelRatio = ratio; for (const fn of [...win.queries.at(-1).listeners]) fn({ matches: false }); },
  };
  return win;
}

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
  'a change of the pixel ratio calls back, and the next change is watched too, for the new ratio': () => {
    const win = fakeWindow(1.5);
    let calls = 0;
    watchPixelRatio(() => { calls++; }, win);
    assert.equal(win.queries.length, 1);
    assert.equal(win.queries[0].query, '(resolution: 1.5dppx)');
    win.move(2);
    assert.equal(calls, 1);
    assert.equal(win.queries.length, 2);
    assert.equal(win.queries[1].query, '(resolution: 2dppx)');
    assert.equal(win.queries[0].listeners.size, 0, 'the old query is let go');
    win.move(1);
    assert.equal(calls, 2);
  },
  'a stopped watch does not call back, and a window with no matchMedia is no error': () => {
    const win = fakeWindow(1);
    let calls = 0;
    const stop = watchPixelRatio(() => { calls++; }, win);
    stop();
    win.move(2);
    assert.equal(calls, 0);
    assert.equal(win.queries[0].listeners.size, 0);
    assert.doesNotThrow(() => watchPixelRatio(() => {}, {})());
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

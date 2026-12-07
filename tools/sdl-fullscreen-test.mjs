// Checks web/sdl/fullscreen.js (a fullscreen request the game makes for its canvas is made for the shell's frame) with fakes, no browser.   node tools/sdl-fullscreen-test.mjs
import assert from 'node:assert/strict';
import * as fullscreen from '../web/sdl/fullscreen.js';

// elements that know whether they are in the frame; the original requestFullscreen records what it was called on and with, and answers
function fixture() {
  const calls = [];
  class Element {
    constructor(name, inside = false) { this.name = name; this.inside = inside; }
    requestFullscreen(...args) { calls.push({ on: this.name, args }); return Promise.resolve(`fullscreen of ${this.name}`); }
  }
  const frame = Object.assign(new Element('frame'), { contains: (element) => element.inside });
  return { Element, frame, calls, canvas: new Element('canvas', true), outside: new Element('outside', false) };
}

const tests = {
  'a request for the game\'s canvas is made for the frame, with the same options and answer': async () => {
    const { Element, frame, calls, canvas } = fixture();
    fullscreen.redirectFullscreen(Element, frame);
    const answer = await canvas.requestFullscreen({ navigationUI: 'hide' });
    assert.deepEqual(calls, [{ on: 'frame', args: [{ navigationUI: 'hide' }] }]);
    assert.equal(answer, 'fullscreen of frame');
  },
  'a request for the frame itself is as it was': async () => {
    const { Element, frame, calls } = fixture();
    fullscreen.redirectFullscreen(Element, frame);
    await frame.requestFullscreen();
    assert.deepEqual(calls, [{ on: 'frame', args: [] }]);
  },
  'a request for an element that is not in the frame is as it was': async () => {
    const { Element, frame, calls, outside } = fixture();
    fullscreen.redirectFullscreen(Element, frame);
    await outside.requestFullscreen();
    assert.deepEqual(calls, [{ on: 'outside', args: [] }]);
  },
  'asking twice does not redirect twice': async () => {
    const { Element, frame, calls, canvas } = fixture();
    fullscreen.redirectFullscreen(Element, frame);
    fullscreen.redirectFullscreen(Element, frame);
    await canvas.requestFullscreen();
    assert.deepEqual(calls, [{ on: 'frame', args: [] }]);
  },
  'a browser without fullscreen is no reason to fail': () => {
    assert.doesNotThrow(() => fullscreen.redirectFullscreen(undefined, {}));
    assert.doesNotThrow(() => fullscreen.redirectFullscreen(class {}, {}));
  },
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

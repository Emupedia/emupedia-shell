// Checks web/aspect.js (the Aspect ratio of a game that draws its own canvas: the choices, what a saved one means, the box a picture of a shape takes in a frame, and the
// order the bar's button goes through them) with plain numbers, no browser.   node tools/aspect-test.mjs
import assert from 'node:assert/strict';
import { ASPECT_CHOICES, aspectOf, fitBox, nextAspect, ratioOf } from '../web/aspect.js';

const tests = {
  'the choices are Stretch to fill, 4:3 (original), 16:10, 16:9 and 21:9, each with a label and a help': () => {
    assert.deepEqual(ASPECT_CHOICES.map((c) => c.id), ['4:3', '16:10', '16:9', '21:9', 'fill']);                       // (Stretch to fill last, as in Raptor's list)
    assert.deepEqual(ASPECT_CHOICES.map((c) => c.label), ['4:3 (original)', '16:10', '16:9', '21:9', 'Stretch to fill']);
    for (const c of ASPECT_CHOICES) assert.ok(c.help.length > 20, c.id);
  },
  'a saved choice is one of them, and Stretch to fill for anything else': () => {
    for (const c of ASPECT_CHOICES) assert.equal(aspectOf(c.id), c.id);
    for (const other of ['', 'square', '16:10 ', null, undefined, 4, {}]) assert.equal(aspectOf(other), 'fill', String(other));
  },
  'the ratio of a choice is its width over its height, and 0 for Stretch to fill': () => {
    assert.equal(ratioOf('fill'), 0);
    assert.equal(ratioOf('4:3'), 4 / 3);
    assert.equal(ratioOf('16:10'), 1.6);
    assert.equal(ratioOf('16:9'), 16 / 9);
    assert.equal(ratioOf('21:9'), 21 / 9);
    assert.equal(ratioOf('nonsense'), 0);
  },
  'the button of the bar goes through the choices in order and comes back to the first': () => {
    assert.equal(nextAspect('fill'), '4:3');
    assert.equal(nextAspect('4:3'), '16:10');
    assert.equal(nextAspect('16:10'), '16:9');
    assert.equal(nextAspect('16:9'), '21:9');
    assert.equal(nextAspect('21:9'), 'fill');
    assert.equal(nextAspect('nonsense'), '4:3');                                       // (a choice that is none is Stretch to fill, so the next is 4:3)
  },
  'a 4:3 picture in a wide frame is as high as the frame, with bars at the sides': () => {
    assert.deepEqual(fitBox({ width: 1920, height: 1080 }, 4 / 3), { width: 1440, height: 1080 });
  },
  'a 16:9 picture in a tall frame is as wide as the frame, with bars above and below': () => {
    assert.deepEqual(fitBox({ width: 800, height: 1000 }, 16 / 9), { width: 800, height: 450 });
  },
  'a picture of the shape of the frame takes all of it, and Stretch to fill (0) takes all of it whatever the shape': () => {
    assert.deepEqual(fitBox({ width: 1600, height: 900 }, 16 / 9), { width: 1600, height: 900 });
    assert.deepEqual(fitBox({ width: 1264, height: 625 }, 0), { width: 1264, height: 625 });
  },
  'the box is whole pixels, at least one each way': () => {
    assert.deepEqual(fitBox({ width: 1001, height: 563 }, 21 / 9), { width: 1001, height: 429 });       // 1001 / (21 / 9) = 429
    assert.deepEqual(fitBox({ width: 3, height: 1 }, 4 / 3), { width: 1, height: 1 });
    assert.deepEqual(fitBox({ width: 0, height: 0 }, 4 / 3), { width: 1, height: 1 });
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try {
    run();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAIL ${name}\n     ${error.message.split('\n').join('\n     ')}`);
  }
}
console.log(failed ? `\n${failed} failed` : `\nall ${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

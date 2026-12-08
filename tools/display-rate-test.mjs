// Checks web/display-rate.js (the rate of the screen, read from the timestamps of requestAnimationFrame, for the name of the display-rate choice of the Frame rate list) with made-up
// timestamps, no browser.   node tools/display-rate-test.mjs
import assert from 'node:assert/strict';
import { createRateMeter, snapHz } from '../web/display-rate.js';

// the timestamps of `count` frames, `gap(i)` ms apart
const feed = (meter, count, gap, start = 1000) => {
  let t = start, said = 0;
  for (let i = 0; i < count; i++) { t += gap(i); said = meter.note(t) || said; }
  return said;
};

const tests = {
  'a screen of 60 Hz is read as 60 after a hundred and twenty frames': () => {
    assert.equal(feed(createRateMeter(), 130, () => 1000 / 60), 60);
  },
  'the wobble of the timestamps does not matter: 147 is 144 (a rate that screens have, within 3%)': () => {
    assert.equal(feed(createRateMeter(), 130, () => 1000 / 147), 144);
    assert.equal(snapHz(147), 144);
    assert.equal(snapHz(61), 60);
    assert.equal(snapHz(100), 100);
    assert.equal(snapHz(130), 130);                               // (not within 3% of a rate that screens have: said as it was read)
  },
  'a frame that comes late is not a slower screen: the 10th percentile of the gaps is the screen\'s own beat': () => {
    assert.equal(feed(createRateMeter(), 130, (i) => (i % 7 === 0 ? 3 * (1000 / 144) : 1000 / 144)), 144);
  },
  'gaps of 100 ms and more (a hidden tab, a stall) are not readings': () => {
    const meter = createRateMeter();
    assert.equal(feed(meter, 130, (i) => (i % 5 === 0 ? 400 : 1000 / 60)), 60);
  },
  'below 25 a second a reading is not believed': () => {
    assert.equal(feed(createRateMeter(), 130, () => 1000 / 20), 0);
  },
  'nothing is said before sixty readings, and the same rate is said once': () => {
    const meter = createRateMeter();
    let t = 0, said = [];
    for (let i = 0; i < 200; i++) { t += 1000 / 120; const hz = meter.note(t); if (hz) said.push(hz); }
    assert.deepEqual(said, [120]);
    const early = createRateMeter();
    assert.equal(feed(early, 50, () => 1000 / 120), 0);
  },
  'a new rate that is higher is said when it is read (the window moved to a faster screen)': () => {
    const meter = createRateMeter();
    const said = [];
    let t = 0;
    for (let i = 0; i < 200; i++) { t += 1000 / 60; const hz = meter.note(t); if (hz) said.push(hz); }
    for (let i = 0; i < 400; i++) { t += 1000 / 144; const hz = meter.note(t); if (hz) said.push(hz); }
    assert.deepEqual(said, [60, 144]);
  },
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

// Checks web/volumes.js (the settings model controls and the Sound rows of a game's own volumes) with a fake page, no browser.   node tools/volumes-test.mjs
import assert from 'node:assert/strict';
import { bindVolumes, volumeControls } from '../web/volumes.js';

// the game's volumes, with a record of what was set
const volumes = (log = []) => [
  { id: 'sfx', label: 'Sound effects', help: 'How loud the <effects> are, "under" the master & more.', dflt: 70, get: () => 55, set: (v) => log.push(['sfx', v]) },
  { id: 'music', label: 'Music', help: 'How loud the music is.', dflt: 100, get: () => null, set: (v) => log.push(['music', v]) },
];

// an input of the page: a value and a list of listeners
function input(value = '0') {
  const listeners = {};
  return { value, addEventListener: (type, fn) => { listeners[type] = fn; }, fire: (type) => listeners[type]?.() };
}

// an input that records the events said on it ('refresh': the game moved the slider)
function watched(value = '0') {
  const i = input(value);
  i.events = [];
  i.dispatchEvent = (e) => { i.events.push(e.type); return true; };
  return i;
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const tests = {
  'the model has one slider for each volume, with its default, label and help': () => {
    const { model } = volumeControls(volumes());
    const sfx = model.split('\n')[0], music = model.split('\n')[1];
    assert.equal(model.split('\n').length, 2);
    assert.match(sfx, /^<input id="vol-sfx" type="range" min="0" max="100" step="1" value="70" /);
    assert.match(sfx, /aria-label="Sound effects volume"/);
    assert.match(music, /id="vol-music"/);
    assert.match(music, /value="100"/);
  },
  'what the label and the help say is escaped': () => {
    const { model } = volumeControls(volumes());
    assert.ok(model.includes('title="How loud the &lt;effects&gt; are, &quot;under&quot; the master &amp; more."'));
    assert.ok(!model.includes('<effects>'));
  },
  'the Sound rows are made in order, from the sliders the page has': () => {
    const { sound } = volumeControls(volumes());
    const els = { 'vol-sfx': { id: 'vol-sfx' }, 'vol-music': { id: 'vol-music' } };
    const calls = [], d = [];
    sound(d, { sel: (id) => els[id] || null, sliderRow: (...args) => { calls.push(args); return { row: calls.length }; } });
    assert.deepEqual(d, [{ row: 1 }, { row: 2 }]);
    assert.deepEqual(calls[0], [els['vol-sfx'], 'Sound effects', 70, { cls: 'mix', aria: 'Sound effects volume' }]);
    assert.deepEqual(calls[1], [els['vol-music'], 'Music', 100, { cls: 'mix', aria: 'Music volume' }]);
  },
  'a volume whose slider is missing from the page has no row': () => {
    const { sound } = volumeControls(volumes());
    const d = [];
    sound(d, { sel: (id) => (id === 'vol-music' ? { id } : null), sliderRow: (el, label) => ({ label }) });
    assert.deepEqual(d, [{ label: 'Music' }]);
  },
  'binding sets each slider from the game and passes the moves to it as numbers': () => {
    const log = [], list = volumes(log), els = { 'vol-sfx': input(), 'vol-music': input() };
    bindVolumes(list, { getElementById: (id) => els[id] || null });
    assert.equal(els['vol-sfx'].value, '55');               // the game says 55
    assert.equal(els['vol-music'].value, '100');            // the game says nothing: the default
    els['vol-sfx'].value = '40';
    els['vol-sfx'].fire('input');
    assert.deepEqual(log, [['sfx', 40]]);
    assert.equal(typeof log[0][1], 'number');
  },
  'refreshing reads the game again and does not add a second listener': () => {
    const log = [], now = { sfx: 55 }, els = { 'vol-sfx': input(), 'vol-music': input() };
    const list = volumes(log);
    list[0].get = () => now.sfx;
    const bound = bindVolumes(list, { getElementById: (id) => els[id] || null });
    assert.equal(els['vol-sfx'].value, '55');
    now.sfx = 20;                                           // the game changed it (another game, another entry)
    bound.refresh();
    assert.equal(els['vol-sfx'].value, '20');
    els['vol-sfx'].value = '30';
    els['vol-sfx'].fire('input');
    assert.deepEqual(log, [['sfx', 30]]);                   // once
  },
  'binding leaves out a slider that is not there': () => {
    const log = [], els = { 'vol-music': input() };
    assert.doesNotThrow(() => bindVolumes(volumes(log), { getElementById: (id) => els[id] || null }));
    els['vol-music'].value = '10';
    els['vol-music'].fire('input');
    assert.deepEqual(log, [['music', 10]]);
  },
  // the game moves its volumes itself (a screen of its own with the same sliders): with a watch, the sliders read it again while it runs, and tell the settings panel
  'with a watch the sliders follow the game from start() to stop(), and say so to the panel once for each move': async () => {
    const log = [], now = { sfx: 55 }, els = { 'vol-sfx': watched(), 'vol-music': watched() };
    const list = volumes(log);
    list[0].get = () => now.sfx;
    const bound = bindVolumes(list, { getElementById: (id) => els[id] || null }, { watch: 10 });
    bound.start();
    now.sfx = 30;
    await sleep(60);
    assert.equal(els['vol-sfx'].value, '30');
    assert.deepEqual(els['vol-sfx'].events, ['refresh']);                 // (once: nothing moved after that)
    assert.deepEqual(els['vol-music'].events, []);
    assert.deepEqual(log, []);                                            // (what the game has is never sent back to it)
    bound.stop();
    now.sfx = 80;
    await sleep(60);
    assert.equal(els['vol-sfx'].value, '30');
  },
  'the watch keeps what it has while the game has no number, and clamps what it gets to 0..100': async () => {
    const now = { sfx: null, music: 250 }, els = { 'vol-sfx': watched('55'), 'vol-music': watched('100') };
    const list = volumes();
    list[0].get = () => now.sfx;
    list[1].get = () => now.music;
    const bound = bindVolumes(list, { getElementById: (id) => els[id] || null }, { watch: 10 });
    els['vol-sfx'].value = '55';
    bound.start();
    await sleep(40);
    assert.equal(els['vol-sfx'].value, '55');                             // (the game says nothing: left alone)
    now.music = -5;
    await sleep(40);
    assert.equal(els['vol-music'].value, '0');
    bound.stop();
  },
  'without a watch start() reads nothing again, and a second start() does not run two watches': async () => {
    const now = { sfx: 55 }, els = { 'vol-sfx': watched(), 'vol-music': watched() };
    const list = volumes();
    list[0].get = () => now.sfx;
    const still = bindVolumes(list, { getElementById: (id) => els[id] || null });
    still.start();
    now.sfx = 10;
    await sleep(40);
    assert.equal(els['vol-sfx'].value, '55');
    let reads = 0;
    list[0].get = () => { reads++; return 55; };
    const bound = bindVolumes(list, { getElementById: (id) => els[id] || null }, { watch: 10 });
    bound.start();
    bound.start();
    reads = 0;
    await sleep(55);
    bound.stop();
    assert.ok(reads > 0 && reads <= 7, `${reads} reads in 55 ms at 10 ms (one watch)`);
  },
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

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
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

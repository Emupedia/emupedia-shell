// Checks web/canvas-video.js (the Picture size, Screen effect and Brightness controls of a game that draws its own canvas: the table of the 19 effects with their texts, the
// HTML of the settings model, what a saved choice means) with plain data, no browser.   node tools/canvas-video-test.mjs
import assert from 'node:assert/strict';
import { EFFECT_NAMES } from '../web/effect-shaders.js';
import { EFFECT_CHOICES, brightnessOf, canvasVideoModel, effectOf } from '../web/canvas-video.js';

const CELLS_SENTENCE = 'At Full size a cell of the picture is one screen pixel and this shows little; a smaller Picture size shows it.';
const count = (text, part) => text.split(part).length - 1;

const tests = {
  'the table has the 19 effects of effect-shaders.js, each with a label, a group and a help': () => {
    assert.equal(EFFECT_CHOICES.length, 19);
    assert.deepEqual(EFFECT_CHOICES.map((c) => c.value).sort(), [...EFFECT_NAMES].sort());
    for (const c of EFFECT_CHOICES) for (const key of ['label', 'group', 'help']) assert.ok(typeof c[key] === 'string' && c[key].trim().length >= 2, `${c.value}.${key}`);
    assert.deepEqual([...new Set(EFFECT_CHOICES.map((c) => c.group))], ['CRT', 'LCD and handhelds', 'Colour', 'Image']);
  },
  'the effects of the CRT and LCD and handhelds groups, and only they, end their help with the sentence about cells': () => {
    for (const c of EFFECT_CHOICES) {
      const draws = c.group === 'CRT' || c.group === 'LCD and handhelds';
      assert.equal(c.cells, draws, c.value);
      assert.equal(c.help.endsWith(CELLS_SENTENCE), draws, c.value);
      if (!draws) assert.ok(!c.help.includes('At Full size'), c.value);
    }
  },
  'no label or help talks of a scaler, a renderer or a GPU (a canvas game has none of them)': () => {
    for (const c of EFFECT_CHOICES) assert.ok(!/scaler|renderer|GPU/i.test(`${c.label} ${c.help}`), c.value);
    assert.ok(!/scaler|renderer|GPU/i.test(canvasVideoModel({ picture: true })));
  },
  'a saved effect is itself when it is off or one of the 19, else off': () => {
    assert.equal(effectOf('crt'), 'crt');
    assert.equal(effectOf('off'), 'off');
    for (const bad of ['bogus', null, undefined, '', 'CRT', 3]) assert.equal(effectOf(bad), 'off', String(bad));
  },
  'a saved brightness is a number from 50 to 200, anything else is 100': () => {
    assert.equal(brightnessOf(50), 50);
    assert.equal(brightnessOf('115'), 115);
    assert.equal(brightnessOf(200), 200);
    for (const bad of ['abc', '', 49, 201, null, undefined, NaN, '1e9']) assert.equal(brightnessOf(bad), 100, String(bad));
  },
  'the model has the three controls once each, the effect list with Off and the 19 in four groups, and a brightness that starts at 100': () => {
    const html = canvasVideoModel({ picture: true });
    for (const id of ['picturesize', 'effect', 'brightness']) assert.equal(count(html, `id="${id}"`), 1, id);
    const effect = html.slice(html.indexOf('id="effect"'), html.indexOf('</select>', html.indexOf('id="effect"')));
    assert.equal(count(effect, '<option value="'), 20);
    assert.ok(effect.includes('<option value="off"'));
    for (const group of ['CRT', 'LCD and handhelds', 'Colour', 'Image']) assert.ok(effect.includes(`<optgroup label="${group}"`), group);
    assert.match(html, /id="brightness" type="range" min="50" max="200" step="5" value="100" data-default="100"/);
  },
  'the picture size list is Full, Half, Third, Quarter, and the smaller ones say how many screen pixels a cell is': () => {
    const html = canvasVideoModel({ picture: true });
    const size = html.slice(html.indexOf('id="picturesize"'), html.indexOf('</select>', html.indexOf('id="picturesize"')));
    assert.deepEqual([...size.matchAll(/<option value="(\d)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]]), [['1', 'Full'], ['2', 'Half'], ['3', 'Third'], ['4', 'Quarter']]);
    for (const n of [2, 3, 4]) assert.match(size, new RegExp(`value="${n}"[^>]*data-help="[^"]*${n} screen pixels`), String(n));
  },
  'a game with no Picture size says nothing of it in the effects, and one with it does': () => {
    const WINDOW_SENTENCE = 'At the size of the window a cell of the picture is one screen pixel and this shows little.';
    const without = canvasVideoModel({ picture: false }), withSize = canvasVideoModel({ picture: true });
    assert.ok(!/Picture size|smaller picture|smaller Picture/i.test(without), 'no mention of a size');
    assert.equal(count(without, WINDOW_SENTENCE), 13, 'the effects that draw cells end with the sentence for the window');   // (7 of the CRT group, 6 of LCD and handhelds)
    assert.equal(count(withSize, CELLS_SENTENCE), 13);
    assert.equal(count(withSize, WINDOW_SENTENCE), 0);
    for (const c of EFFECT_CHOICES) assert.ok(c.what && c.help.startsWith(c.what), c.value);
  },
  'a game that cannot take a size has no Picture size control': () => {
    const html = canvasVideoModel({ picture: false });
    assert.equal(count(html, 'picturesize'), 0);
    assert.equal(count(html, 'id="effect"'), 1);
    assert.equal(count(html, 'id="brightness"'), 1);
  },
};

// the code a page downloads when a player first chooses a screen effect: display.js and what it imports, followed through the files like the packing of a game's page does
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
function closure(entry) {
  const seen = new Set(), todo = [entry];
  while (todo.length) {
    const file = todo.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const text = fs.readFileSync(path.join(web, file), 'utf8');
    for (const m of text.matchAll(/\b(?:import|export)\s*(?:[^'";]*?\bfrom\s*)?['"](\.{1,2}\/[^'"]+)['"]|\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) todo.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1] ?? m[2])));
  }
  return [...seen].sort();
}
tests['choosing a first effect downloads display.js, effect-shaders.js and picture-size.js, and no scaler code (the WGSL of the effects is another file, for the WebGPU renderer)'] = () => {
  assert.deepEqual(closure('display.js'), ['display.js', 'effect-shaders.js', 'picture-size.js']);
  assert.ok(!closure('effect-shaders.js').some((f) => /scaler|lq-table|hqx-table/.test(f)));
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

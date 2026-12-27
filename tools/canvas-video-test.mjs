// Checks web/canvas-video.js (the Scale, Screen effect and Brightness controls of a game that draws its own canvas: the table of the 21 effects with their texts, the
// HTML of the settings model, what a saved choice means) with plain data, no browser.   node tools/canvas-video-test.mjs
import assert from 'node:assert/strict';
import { EFFECT_NAMES } from '../web/effect-shaders.js';
import { EFFECT_CHOICES, bindCanvasVideo, brightnessOf, canvasVideoModel, effectOf, sizeLabel } from '../web/canvas-video.js';

const CELLS_SENTENCE = 'At 1x a cell of the picture is one screen pixel and this shows little; a smaller Scale shows it.';
const count = (text, part) => text.split(part).length - 1;

const tests = {
  'the table has the 21 effects of effect-shaders.js, each with a label, a group and a help': () => {
    assert.equal(EFFECT_CHOICES.length, 21);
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
  'the effects and a game without Scale say nothing of a scaler, a renderer or a GPU; a game with Scale has a Scaler, whose texts say nothing of renderers or a GPU (the player chooses none for it)': () => {
    for (const c of EFFECT_CHOICES) assert.ok(!/scaler|renderer|GPU/i.test(`${c.label} ${c.help}`), c.value);
    assert.ok(!/scaler|renderer|GPU/i.test(canvasVideoModel({ picture: false })));
    assert.deepEqual(canvasVideoModel({ picture: true }).match(/[^.;">]*(?:renderer|GPU)[^.;"<]*/gi), null);
  },
  'a saved effect is itself when it is off or one of the 21, else off': () => {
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
  'the model has the three controls once each, the effect list with Off and the 21 in four groups, and a brightness that starts at 100': () => {
    const html = canvasVideoModel({ picture: true });
    for (const id of ['picturesize', 'effect', 'brightness']) assert.equal(count(html, `id="${id}"`), 1, id);
    const effect = html.slice(html.indexOf('id="effect"'), html.indexOf('</select>', html.indexOf('id="effect"')));
    assert.equal(count(effect, '<option value="'), 22);
    assert.ok(effect.includes('<option value="off"'));
    for (const group of ['CRT', 'LCD and handhelds', 'Colour', 'Image']) assert.ok(effect.includes(`<optgroup label="${group}"`), group);
    assert.match(html, /id="brightness" type="range" min="50" max="200" step="5" value="100" data-default="100"/);
  },
  'a game with no screen effects has no Effects control and keeps Brightness and the rest': () => {
    const html = canvasVideoModel({ effects: false });
    assert.equal(count(html, 'id="effect"'), 0);
    assert.equal(count(html, 'id="brightness"'), 1);
    assert.equal(count(canvasVideoModel(), 'id="effect"'), 1);
    assert.equal(count(canvasVideoModel({ picture: true, effects: false }), 'id="picturesize"'), 1);
  },
  'a saved effect is loaded when the game has effects and ignored when it has none': () => {
    const element = () => ({ addEventListener() {}, classList: { toggle() {} }, style: { setProperty() {} }, ownerDocument: { addEventListener() {} } });
    const bind = (options) => {
      let loads = 0;
      const core = { el: { frame: element() }, prefs: { get: (name, dflt) => (name === 'effect' ? 'crt' : dflt), set() {} }, toast() {}, toggle() {} };
      bindCanvasVideo(core, { ...options, load: () => { loads++; return new Promise(() => {}); } });       // (the code of the effects never arrives: only whether it was asked for)
      return loads;
    };
    assert.equal(bind({}), 1);
    assert.equal(bind({ effects: false }), 0);
  },
  'the Scale list is 1x, 0.5x, 0.33x, 0.25x, and the smaller ones say how many screen pixels a cell is': () => {
    const html = canvasVideoModel({ picture: true });
    const size = html.slice(html.indexOf('id="picturesize"'), html.indexOf('</select>', html.indexOf('id="picturesize"')));
    assert.deepEqual([...size.matchAll(/<option value="(\d)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]]), [['1', '1x'], ['2', '0.5x'], ['3', '0.33x'], ['4', '0.25x']]);
    for (const n of [2, 3, 4]) assert.match(size, new RegExp(`value="${n}"[^>]*data-help="[^"]*${n} screen pixels`), String(n));
  },
  'a game with no Scale says nothing of it in the effects, and one with it does': () => {
    const WINDOW_SENTENCE = 'At the size of the window a cell of the picture is one screen pixel and this shows little.';
    const without = canvasVideoModel({ picture: false }), withSize = canvasVideoModel({ picture: true });
    assert.ok(!/\bScale\b|smaller picture/i.test(without), 'no mention of a size');
    assert.equal(count(without, WINDOW_SENTENCE), 13, 'the effects that draw cells end with the sentence for the window');   // (7 of the CRT group, 6 of LCD and handhelds)
    assert.equal(count(withSize, CELLS_SENTENCE), 13);
    assert.equal(count(withSize, WINDOW_SENTENCE), 0);
    for (const c of EFFECT_CHOICES) assert.ok(c.what && c.help.startsWith(c.what), c.value);
  },
  'a Scale label says the resolution that it gives: the label, then the width and the height in brackets, and the label alone while there is no box to say it for': () => {
    const box = { width: 1920, height: 1080 };
    assert.equal(sizeLabel('1x', box, { divisor: 1 }), '1x (1920×1080)');
    assert.equal(sizeLabel('0.5x', box, { divisor: 2 }), '0.5x (960×540)');
    assert.equal(sizeLabel('0.33x', box, { divisor: 3 }), '0.33x (640×360)');
    assert.equal(sizeLabel('0.25x', box, { divisor: 4 }), '0.25x (480×270)');
    assert.equal(sizeLabel('0.5x', box, { divisor: 2, density: 1.5 }), '0.5x (1440×810)');   // (a game that draws at device resolution: its pixels, not CSS pixels)
    // a game that cannot draw below a size (min): the label says what it will draw
    assert.equal(sizeLabel('0.25x', { width: 1280, height: 647 }, { divisor: 4, min: { width: 320, height: 200 } }), '0.25x (396×200)');
    assert.equal(sizeLabel('0.25x', { width: 1280, height: 647 }, { divisor: 4, density: 1.5, min: { width: 320, height: 200 } }), '0.25x (594×300)');
    assert.equal(sizeLabel('0.5x', null, { divisor: 2 }), '0.5x');
    assert.equal(sizeLabel('0.5x', { width: 0, height: 0 }, { divisor: 2 }), '0.5x');
  },
  'a game that cannot take a size has no Scale control': () => {
    const html = canvasVideoModel({ picture: false });
    assert.equal(count(html, 'picturesize'), 0);
    assert.equal(count(html, 'id="effect"'), 1);
    assert.equal(count(html, 'id="brightness"'), 1);
  },
};

// the code a page downloads when a player first chooses a screen effect: display.js and what it imports at once, followed through the files. What is behind an import() comes only when it is asked for
// (`later`: those too, as the packing of a game's page follows them, so that they are there to be asked for)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const AT_ONCE = /\b(?:import|export)\s*(?:[^'";]*?\bfrom\s*)?['"](\.{1,2}\/[^'"]+)['"]/g;
const LATER = /\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
function closure(entry, { later = false } = {}) {
  const seen = new Set(), todo = [entry];
  while (todo.length) {
    const file = todo.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const text = fs.readFileSync(path.join(web, file), 'utf8');
    for (const pattern of later ? [AT_ONCE, LATER] : [AT_ONCE]) for (const m of text.matchAll(pattern)) todo.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1])));
  }
  return [...seen].sort();
}
tests['choosing a first effect downloads display.js, effect-shaders.js (with fsr-body.js and fxaa-body.js), fsr-shader.js (FSR 1 as a scaler) and picture-size.js; the other scalers\' code is asked for only when one is chosen'] = () => {
  assert.deepEqual(closure('display.js'), ['display.js', 'effect-shaders.js', 'fsr-body.js', 'fsr-shader.js', 'fxaa-body.js', 'picture-size.js']);
  const all = closure('display.js', { later: true });
  for (const file of ['scaler-passes.js', 'scaler-runner.js', 'scaler-shaders.js']) assert.ok(all.includes(file), file);
  assert.ok(!closure('effect-shaders.js', { later: true }).some((f) => /scaler|lq-table|hqx-table/.test(f)));
};


// ---- what a game can ask for besides the picture size: an Aspect ratio, a Renderer to show, a Frame rate, its own Brightness and Gamma
const select = (html, id) => html.slice(html.indexOf(`id="${id}"`), html.indexOf('</select>', html.indexOf(`id="${id}"`)));
const optionsOf = (text) => [...text.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]]);
tests['the Aspect ratio control is there only for a game that asks for it: a select of 4:3 (original), 16:10, 16:9, 21:9 and Stretch to fill, each with a help'] = () => {
  assert.equal(count(canvasVideoModel({ picture: true }), 'id="shape"'), 0);
  const html = canvasVideoModel({ picture: true, aspect: true });
  assert.equal(count(html, 'id="shape"'), 1);
  assert.match(html, /<select id="shape" aria-label="Aspect ratio">/);
  const shape = select(html, 'shape');
  assert.deepEqual(optionsOf(shape), [['4:3', '4:3 (original)'], ['16:10', '16:10'], ['16:9', '16:9'], ['21:9', '21:9'], ['fill', 'Stretch to fill']]);
  assert.equal(count(shape, 'data-help="'), 5);
};
tests['the Renderer is a select that cannot be changed, with the name of what draws, when a game says it'] = () => {
  assert.equal(count(canvasVideoModel({ picture: true }), 'id="renderer"'), 0);
  const html = canvasVideoModel({ picture: true, renderer: 'WebGL 2 <test>' });
  assert.match(html, /<select id="renderer" aria-label="Renderer" disabled data-readonly="true">/);
  assert.deepEqual(optionsOf(select(html, 'renderer')), [['renderer', 'WebGL 2 &lt;test&gt;']]);        // (the name is text: nothing in it is HTML)
};
tests['a game that has more than one renderer gets a select that can be changed, with its choices and their help; what is picked is kept and said to the game'] = () => {
  const choices = [{ value: 'webgl2', label: 'WebGL 2', help: 'The graphics card.' }, { value: 'soft', label: 'Software', help: 'The processor.' }];
  const html = canvasVideoModel({ picture: true, renderer: { choices, dflt: 'webgl2', set() {} } });
  assert.match(html, /<select id="renderer" aria-label="Renderer">/);
  assert.deepEqual(optionsOf(select(html, 'renderer')), [['webgl2', 'WebGL 2'], ['soft', 'Software']]);
  assert.ok(html.includes('<option value="soft" data-help="The processor.">Software</option>'));
  const bind = (kept) => {
    const said = [], stored = [], listeners = {};
    const control = { value: '', addEventListener: (type, run) => { listeners[type] = run; } };
    const element = () => ({ addEventListener() {}, classList: { toggle() {} }, style: { setProperty() {} }, ownerDocument: { addEventListener() {} } });
    const core = { el: { frame: element(), renderer: control }, prefs: { get: (name, dflt) => (name === 'renderer' && kept !== undefined ? kept : dflt), set: (...pair) => stored.push(pair) }, toast() {}, toggle() {} };
    bindCanvasVideo(core, { picture: { size() {}, renderer: { choices, dflt: 'webgl2', set: (value) => said.push(value) } }, load: () => new Promise(() => {}) });
    return { control, said, stored, pick: (value) => { control.value = value; listeners.change(); } };
  };
  assert.equal(bind().control.value, 'webgl2');
  assert.equal(bind('soft').control.value, 'soft');
  assert.equal(bind('direct3d').control.value, 'webgl2'); // (something else that was kept is the default)
  const one = bind('webgl2');
  assert.deepEqual(one.said, []); // (nothing is said to the game by showing it)
  one.pick('soft');
  assert.deepEqual(one.stored, [['renderer', 'soft']]);
  assert.deepEqual(one.said, ['soft']);
};
tests['the Frame rate is a select of the choices that a game gives, each with its help, and the default is the one chosen'] = () => {
  assert.equal(count(canvasVideoModel({ picture: true }), 'id="smooth"'), 0);
  const choices = [{ value: '0', label: 'Display rate', help: 'As fast as your screen.' }, { value: '60', label: '60 fps', help: 'Sixty a second at most.' }, { value: '30', label: '30 fps', help: 'Thirty.' }];
  const html = canvasVideoModel({ picture: true, frameRate: { choices, dflt: '60' } });
  assert.match(html, /<select id="smooth" aria-label="Frame rate" data-default="60">/);
  assert.deepEqual(optionsOf(select(html, 'smooth')), [['0', 'Display rate'], ['60', '60 fps'], ['30', '30 fps']]);
  assert.ok(html.includes('<option value="60" data-help="Sixty a second at most.">60 fps</option>'));
  // the choice that follows the screen is marked (the shell puts the rate of the screen in its name), and the others are not
  const marked = canvasVideoModel({ picture: true, frameRate: { choices: [{ ...choices[1] }, { ...choices[2] }, { ...choices[0], display: true }], dflt: '0' } });
  assert.equal(count(marked, 'data-display'), 1);
  assert.ok(marked.includes('<option value="0" data-help="As fast as your screen." data-display>Display rate</option>'));
};
tests['a game with its own Brightness and Gamma gets sliders from 0 to 100 at the defaults it says, and no brightness of 50 to 200 (the filter)'] = () => {
  const html = canvasVideoModel({ picture: true, light: { brightness: { dflt: 0 }, gamma: { dflt: 58 } } });
  assert.equal(count(html, 'id="brightness"'), 1);
  assert.match(html, /id="brightness" type="range" min="0" max="100" step="1" value="0" data-default="0" aria-label="Brightness"/);
  assert.match(html, /id="gamma" type="range" min="0" max="100" step="1" value="58" data-default="58" aria-label="Gamma"/);
  assert.ok(!html.includes('min="50" max="200"'));
  // (a game without them keeps the filter, and no gamma)
  assert.equal(count(canvasVideoModel({ picture: true }), 'id="gamma"'), 0);
};
tests['a game with a Brightness of its own and no Gamma gets the one slider (Quake II has one, as its Video options do)'] = () => {
  const html = canvasVideoModel({ picture: true, light: { brightness: { dflt: 47 } } });
  assert.equal(count(html, 'id="brightness"'), 1);
  assert.match(html, /id="brightness" type="range" min="0" max="100" step="1" value="47" data-default="47" aria-label="Brightness"/);
  assert.equal(count(html, 'id="gamma"'), 0);
  assert.ok(!html.includes('min="50" max="200"'));
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

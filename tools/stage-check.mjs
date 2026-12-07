// Browser checks of the stage, the core and the bar of the shell, in a Chrome of its own (tools/lib/chrome.mjs):
//
//   node tools/stage-check.mjs [--snapshot]
//
// --snapshot writes build/stage-indexed.html, the stage as it is for a game with the 320x200 picture (what Raptor has), from the code as it is now: make it before a change
// to dom.js, and the check "the picture kind is as it was" then shows that the change left that kind alone.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, serveFolder } from './lib/chrome.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SNAPSHOT = path.join(root, 'build', 'stage-indexed.html');

const PAGE = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/web/style.css"><body><main></main><canvas id="g" width="640" height="480"></canvas></body>';

// the settings model controls that a game with its own canvas keeps
const CANVAS_MODEL = ['b-forget', 'barcorner', 'barpos', 'fpsshow', 'pick-import'];
// the elements of the stage (outside the model) that only the 320x200 picture has
const PICTURE_ONLY = ['b-aspect', 'b-capture', 'b-wide', 'backdrop', 'scanmask', 'screen'];

const server = await serveFolder(root, 0, { '/check.html': PAGE });
const chrome = await launchChrome({ port: 9400 + Math.floor(Math.random() * 90) });
const fresh = async () => { await chrome.navigate(`${server.url}check.html`); await chrome.waitFor(`document.readyState === 'complete' && !!document.querySelector('main')`, 10000, 'the page'); };

// the ids of the stage outside its settings model, and of the model (without the help texts)
const IDS = `(() => {
  const all = [...document.querySelectorAll('#stage [id]')].map((e) => e.id).filter((id) => id !== 'g');       // (g: the canvas of this check's own page)
  const model = [...document.querySelectorAll('#settings-model [id]')].map((e) => e.id).filter((id) => !id.startsWith('help-'));
  return { stage: all.filter((id) => !model.includes(id) && id !== 'settings-model' && !id.startsWith('help-')).sort(), model: model.sort() };
})()`;
const BUILD_DOS = `(async () => { const { buildStage } = await import('/web/dom.js'); buildStage(document.querySelector('main'), { label: 'x', model: '', about: '' }); })()`;
const BUILD_CANVAS = `(async () => { const { buildStage } = await import('/web/dom.js'); buildStage(document.querySelector('main'), { canvas: document.getElementById('g'), label: 'Game', model: '', about: '' }); })()`;

const checks = {
  'the picture kind is as it was': async () => {
    await fresh();
    await chrome.evaluate(BUILD_DOS);
    // (the pictures of the stage name the local server, which has a different port each time)
    const html = (await chrome.evaluate(`document.querySelector('#stage').outerHTML`)).replaceAll(server.url, 'http://SITE/');
    if (process.argv.includes('--snapshot')) { fs.mkdirSync(path.dirname(SNAPSHOT), { recursive: true }); fs.writeFileSync(SNAPSHOT, html); console.log(`wrote ${SNAPSHOT} (${html.length} characters)`); return; }
    if (!fs.existsSync(SNAPSHOT)) throw new Error('there is no build/stage-indexed.html: run with --snapshot on the unchanged code first');
    const was = fs.readFileSync(SNAPSHOT, 'utf8');
    if (html !== was) {
      let i = 0;
      while (html[i] === was[i]) i++;
      throw new Error(`the stage differs at character ${i}:\n  now:  ${JSON.stringify(html.slice(i - 40, i + 80))}\n  was:  ${JSON.stringify(was.slice(i - 40, i + 80))}`);
    }
  },
  'the canvas kind has no picture, scaler or input controls': async () => {
    await fresh();
    await chrome.evaluate(BUILD_DOS);
    const dos = await chrome.evaluate(IDS);
    await fresh();
    await chrome.evaluate(BUILD_CANVAS);
    const canvas = await chrome.evaluate(IDS);
    const expectedStage = dos.stage.filter((id) => !PICTURE_ONLY.includes(id)).sort();
    if (JSON.stringify(canvas.stage) !== JSON.stringify(expectedStage)) throw new Error(`stage ids:\n  got      ${canvas.stage}\n  expected ${expectedStage}`);
    if (JSON.stringify(canvas.model) !== JSON.stringify(CANVAS_MODEL)) throw new Error(`model ids:\n  got      ${canvas.model}\n  expected ${CANVAS_MODEL}`);
  },
  'the game\'s canvas is in the frame, focusable and labelled': async () => {
    await fresh();
    await chrome.evaluate(BUILD_CANVAS);
    const got = await chrome.evaluate(`(() => { const g = document.getElementById('g'), f = document.querySelector('#frame'); return { inFrame: g.parentElement === f, first: f.firstElementChild === g, tabindex: g.getAttribute('tabindex'), cls: g.className, label: g.getAttribute('aria-label'), frameClass: f.className }; })()`);
    const want = { inFrame: true, first: true, tabindex: '0', cls: 'game-canvas', label: 'Game', frameClass: 'frame canvas-game' };
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  },
  'the game\'s canvas fills the frame, and the frame the window': async () => {
    await fresh();
    await chrome.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false });
    await chrome.evaluate(BUILD_CANVAS);
    const got = await chrome.evaluate(`(() => { document.querySelector('#stage').hidden = false; const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; }; return { canvas: r(document.getElementById('g')), frame: r(document.querySelector('#frame')) }; })()`);
    await chrome.send('Emulation.clearDeviceMetricsOverride');
    if (JSON.stringify(got) !== JSON.stringify({ canvas: [800, 600], frame: [800, 600] })) throw new Error(`got ${JSON.stringify(got)}, expected both 800 by 600`);
  },
};

// the core finds the elements of the stage
checks['the core takes the game\'s canvas, and has nothing for what the canvas kind lacks'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_CANVAS);
  const got = await chrome.evaluate(`(async () => {
    const { createCore } = await import('/web/core.js');
    const core = createCore({ id: 't', canvas: document.getElementById('g') });
    return { canvas: core.el.canvas === document.getElementById('g'), frame: !!core.el.frame, full: !!core.el.full, sound: !!core.el.sound, scaling: core.el.scaling, capture: core.el.capture, wide: core.el.wide, shape: core.el.shape };
  })()`);
  const want = { canvas: true, frame: true, full: true, sound: true, scaling: null, capture: null, wide: null, shape: null };
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};
checks['the core without a canvas option finds the picture, as before'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_DOS);
  const got = await chrome.evaluate(`(async () => {
    const { createCore } = await import('/web/core.js');
    const core = createCore({ id: 't' });
    return { canvas: core.el.canvas === document.querySelector('#screen'), scaling: !!core.el.scaling, capture: !!core.el.capture };
  })()`);
  if (JSON.stringify(got) !== JSON.stringify({ canvas: true, scaling: true, capture: true })) throw new Error(`got ${JSON.stringify(got)}`);
};

let failed = 0;
try {
  for (const [name, run] of Object.entries(checks)) {
    try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
  }
} finally {
  await chrome.close();
  await server.close();
}
console.log(failed ? `${failed} failed` : `${Object.keys(checks).length} passed`);
process.exit(failed ? 1 : 0);

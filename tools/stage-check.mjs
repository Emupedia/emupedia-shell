// Browser checks of the stage, the core and the bar of the shell, in a Chrome of its own (tools/lib/chrome.mjs):
//
//   node tools/stage-check.mjs [--snapshot]
//
// --snapshot writes build/stage-indexed.html, the stage as it is for a game with the 320x200 picture (what Raptor has), from the code as it is now: make it before a change
// to dom.js, and the check "the picture kind is as it was" then shows that the change left that kind alone.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, serveFolder, sleep } from './lib/chrome.mjs';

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

// the bar of a stage for a game with its own canvas: the rows of the settings panel, read from its DOM
const ROWS = `const rows = () => [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange, #bar-panel .grp, #bar-panel .note, #bar-panel .pinfo, #bar-panel .sep, #bar-panel .ptext')].map((e) => ({
    cls: (e.getAttribute('class') || '').split(/\\s+/).filter((c) => c !== 'on').sort().join(' '),
    label: (e.querySelector('.rl') || e).textContent.replace(/\\s+/g, ' ').trim(),
    value: e.querySelector('.rv') ? e.querySelector('.rv').textContent.trim() : '',
  }));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const open = async (label) => { [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === label).click(); await wait(400); };
  const back = async () => { document.querySelector('#bar-panel .prow.back').click(); await wait(400); };`;
const BUILD_BAR = `(async () => {
  const { buildStage } = await import('/web/dom.js');
  const { createCore } = await import('/web/core.js');
  const { createBar } = await import('/web/bar.js');
  const { volumeControls } = await import('/web/volumes.js');
  const vols = [{ id: 'sfx', label: 'Sound effects', help: 'h', dflt: 70, get: () => 70, set() {} }, { id: 'music', label: 'Music', help: 'h', dflt: 100, get: () => 100, set() {} }];
  const v = volumeControls(vols);
  buildStage(document.querySelector('main'), { canvas: document.getElementById('g'), label: 'Game', model: v.model, about: '<section class="about-block" data-about="game"><h3>G</h3></section>' });
  const core = createCore({ id: 't', canvas: document.getElementById('g') });
  // a Game section that has the data rows, to try Export data with an answer that is a promise
  window.__files = async () => [{ name: 'save.bin', bytes: new Uint8Array([1, 2, 3]) }];
  createBar(core, {
    menu: { sound: v.sound, game: { value: () => 'x', help: 'h', rows: (d, ui) => ui.dataRows(d) } },
    about: { label: 'About G', help: 'h' },
    data: { available: () => true, files: window.__files, importable: () => false, read: async () => ({ lines: [], parts: {} }), apply: async () => {} },
  });
})()`;

checks['the bar of a canvas stage lists only the sections the game has'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_BAR);
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await wait(500);
    const out = { top: rows().filter((r) => r.cls.includes('go')).map((r) => r.label) };
    await open('Sound'); out.sound = rows().filter((r) => !r.cls.includes('back')).map((r) => r.label); await back();
    await open('User Interface'); out.interface = rows().filter((r) => !r.cls.includes('back') && !r.cls.includes('sep')).map((r) => r.label); await back();
    await open('Game'); out.game = rows().filter((r) => !r.cls.includes('back') && !r.cls.includes('sep')).map((r) => r.label);
    return out;
  })()`);
  const want = {
    top: ['Game', 'Sound', 'User Interface', 'About'],
    sound: ['Master', 'Sound effects', 'Music'],
    interface: ['FPS counter', 'UI Scale', 'Vertical volume slider', 'Bar position', 'Minimal game bar', 'Minimal bar corner', 'Keep game bar visible', 'Ask before closing the page'],
    game: ['Export data', 'Import data…', 'Forget data'],
  };
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}\n      expected ${JSON.stringify(want)}`);
};
checks['Export data works when the game answers with a promise'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_BAR);
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    const made = [];
    const realCreate = URL.createObjectURL;
    URL.createObjectURL = (blob) => { made.push({ type: blob.type, size: blob.size }); return realCreate.call(URL, blob); };
    HTMLAnchorElement.prototype.click = function () { made.push({ download: this.download }); };
    document.querySelector('#b-settings').click();
    await wait(500);
    await open('Game');
    await open('Export data');
    await wait(500);
    return made;
  })()`);
  if (got.length !== 2 || got[0].type !== 'application/zip' || !(got[0].size > 100) || !/^t-save-data-\d{8}\.zip$/.test(got[1].download)) throw new Error(`got ${JSON.stringify(got)}`);
};

// the assembled shell for a game with its own canvas (canvas-shell.js)
const MAKE_SHELL = (sdl) => `(async () => {
  const { createCanvasShell } = await import('/web/canvas-shell.js');
  const set = [];
  window.__set = set;
  window.__shell = createCanvasShell({
    id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: ${sdl},
    volumes: [
      { id: 'sfx', label: 'Sound effects', help: 'h', dflt: 70, get: () => 70, set: (v) => set.push(['sfx', v]) },
      { id: 'music', label: 'Music', help: 'h', dflt: 100, get: () => 100, set: (v) => set.push(['music', v]) },
    ],
  });
  window.__shell.show();
  window.__shell.start();
})()`;

checks['createCanvasShell makes a stage that shows, runs and has the game\'s canvas focused'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_SHELL(false));
  const got = await chrome.evaluate(`({ visible: !document.querySelector('#stage').hidden, inFrame: document.querySelector('#frame').contains(document.getElementById('g')), focused: document.activeElement === document.getElementById('g'), running: window.__shell.running })`);
  if (JSON.stringify(got) !== JSON.stringify({ visible: true, inFrame: true, focused: true, running: true })) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['the Sound section has the master volume and the game\'s volumes, and a moved slider reaches the game'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_SHELL(false));
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await wait(500);
    await open('Sound');
    const labels = rows().filter((r) => !r.cls.includes('back')).map((r) => r.label);
    const music = [...document.querySelectorAll('#bar-panel .prange')].find((r) => r.querySelector('.rl').textContent.trim() === 'Music').querySelector('input');
    music.value = '40';
    music.dispatchEvent(new Event('input', { bubbles: true }));
    return { labels, set: window.__set };
  })()`);
  const want = { labels: ['Master', 'Sound effects', 'Music'], set: [['sfx', 70], ['music', 100], ['music', 40]].filter((x) => x[1] === 40) };
  // (the sliders were set from the game when the shell was made, which does not call set: only the move does)
  if (JSON.stringify(got.labels) !== JSON.stringify(want.labels) || JSON.stringify(got.set) !== JSON.stringify(want.set)) throw new Error(`got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};
checks['the bar\'s keys and button release do not bubble up to window, the game\'s do'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_SHELL(false));
  const got = await chrome.evaluate(`(() => {
    const seen = [];
    // the game's SDL listens on window in the bubble phase, registered after the shell
    for (const type of ['keydown', 'keyup', 'keypress', 'mouseup']) addEventListener(type, (e) => seen.push(type + ':' + (e.target.id || e.target.tagName)));
    const key = (type, target) => target.dispatchEvent(new KeyboardEvent(type, { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }));
    const gear = document.querySelector('#b-settings'), canvas = document.getElementById('g');
    key('keydown', gear); key('keyup', gear); key('keydown', canvas); key('keyup', canvas);
    gear.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    canvas.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    return seen;
  })()`);
  const want = ['keydown:g', 'keyup:g', 'mouseup:g'];
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};
checks['refreshVolumes sets the sliders from the game again'] = async () => {
  await fresh();
  const got = await chrome.evaluate(`(async () => {
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    const now = { sfx: 70 };
    const shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), volumes: [{ id: 'sfx', label: 'Sound effects', help: 'h', dflt: 70, get: () => now.sfx, set() {} }] });
    const slider = () => document.getElementById('vol-sfx').value;
    const before = slider();
    now.sfx = 25;
    shell.refreshVolumes();
    return { before, after: slider() };
  })()`);
  if (JSON.stringify(got) !== JSON.stringify({ before: '70', after: '25' })) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['the canvas shell loads none of the picture and input code'] = async () => {
  await chrome.send('Network.enable');
  const urls = [];
  chrome.onEvent((e) => { if (e.method === 'Network.requestWillBeSent') urls.push(e.params.request.url); });
  await fresh();
  await chrome.evaluate(MAKE_SHELL(true));
  const bad = urls.filter((u) => /\/(video|input|touch|gl-renderer|gpu-renderer|effect-shaders|depixel|hq|lq)[-.a-z0-9]*\.js|scaler-/.test(u));
  if (bad.length) throw new Error(`loaded: ${bad.join(', ')}`);
  if (!urls.some((u) => u.endsWith('/web/canvas-shell.js'))) throw new Error('the recording saw no request for canvas-shell.js');
};
checks['with the SDL kit the game\'s pointer lock is raw, its fullscreen is the frame\'s and the master volume has a gain to set'] = async () => {
  await fresh();
  const got = await chrome.evaluate(`(async () => {
    const calls = [];
    Element.prototype.requestPointerLock = function (...a) { calls.push(['lock', this.id || this.tagName, JSON.stringify(a[0])]); return Promise.resolve(); };
    Element.prototype.requestFullscreen = function (...a) { calls.push(['fullscreen', this.id || this.tagName]); return Promise.resolve(); };
    await ${MAKE_SHELL(true)};
    const g = document.getElementById('g');
    await g.requestPointerLock();
    await g.requestFullscreen();
    return { calls, audio: typeof window.__shell.kit.audio.setVolume, ctx: window.__shell.kit.audio.ctx };
  })()`);
  const want = { calls: [['lock', 'g', '{"unadjustedMovement":true}'], ['fullscreen', 'frame']], audio: 'function', ctx: null };
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};
checks['the saved master volume and mute are on the game\'s sound as soon as it has any'] = async () => {
  const gains = async (muted, volume) => {
    await fresh();
    return chrome.evaluate(`(async () => {
      localStorage.setItem('t.muted', '${muted}');
      localStorage.setItem('t.volume', '${volume}');
      const made = [], createGain = AudioContext.prototype.createGain;
      AudioContext.prototype.createGain = function () { const g = createGain.call(this); made.push(g); return g; };
      try {
        await ${MAKE_SHELL(true)};
        const ctx = new AudioContext();
        ctx.createScriptProcessor(1024, 0, 2).connect(ctx.destination);       // the game's sound output, as SDL makes it
        return made.map((g) => Math.round(g.gain.value * 1000) / 1000);
      } finally {
        localStorage.removeItem('t.muted');
        localStorage.removeItem('t.volume');
      }
    })()`);
  };
  const muted = await gains('1', '30'), loud = await gains('0', '30');
  if (JSON.stringify(muted) !== '[0]' || JSON.stringify(loud) !== '[0.3]') throw new Error(`muted: ${JSON.stringify(muted)} (expected [0]), not muted at 30: ${JSON.stringify(loud)} (expected [0.3])`);
};
checks['a click on the game after the settings panel gives it the keyboard back, even when the game cancels the mouse down'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_SHELL(false));
  const above = await chrome.evaluate(`(() => {
    document.getElementById('g').addEventListener('mousedown', (e) => e.preventDefault());     // (as the game's SDL may)
    const gear = document.querySelector('#b-settings');
    gear.focus();
    gear.click();
    return document.elementFromPoint(60, 60)?.id;
  })()`);
  await sleep(500);
  const target = await chrome.evaluate(`document.elementFromPoint(60, 60)?.id`);
  if (target !== 'g') throw new Error(`the point of the click is on ${target || above || 'nothing'}, not on the game's canvas`);
  for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x: 60, y: 60, button: 'left', clickCount: 1 });
  await sleep(300);
  const focused = await chrome.evaluate(`document.activeElement.id || document.activeElement.tagName`);
  if (focused !== 'g') throw new Error(`the focus is on ${focused}`);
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

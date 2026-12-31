// Browser checks of the stage, the core and the bar of the shell, in a Chrome of its own (tools/lib/chrome.mjs):
//
//   node tools/stage-check.mjs [--snapshot] [--only=<text>] [--only-file=<json>] [--record=<json>] [--gl]
//
// --gl: on Windows, Chrome draws with OpenGL instead of Direct3D, which compiles the scalers' shaders far faster (tools/test.mjs does this except with --all).
// Without it the graphics are those of a player on Windows: run without it before a release.
// --only: just the checks whose name has the text.  --only-file: just the checks named in a JSON list.  --record: writes, for each check that ran, whether it
// passed, how long it took and which files it loaded or read (tools/test.mjs runs a check again when one of those changed).
// --snapshot writes build/stage-indexed.html, the stage as it is for a game with the 320x200 picture (what Raptor has), from the code as it is now: make it before a change
// to dom.js, and the check "the picture kind is as it was" then shows that the change left that kind alone.

import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, serveFolder, sleep } from './lib/chrome.mjs';
import { takeReads } from './lib/record-deps.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SNAPSHOT = path.join(root, 'build', 'stage-indexed.html');
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7);        // --only=<text>: just the checks whose name has it

// (animations and transitions take no time in this page, so that what is measured is where things end up, at once: no check looks at one while it runs)
const PAGE = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/web/style.css"><style>*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition-duration: 0s !important; transition-delay: 0s !important }</style><body><main></main><canvas id="g" width="640" height="480"></canvas></body>';

// the settings model controls that a game with its own canvas keeps
const CANVAS_MODEL = ['b-forget', 'barcorner', 'barpos', 'fpsshow', 'pick-import'];
// the elements of the stage (outside the model) that only the 320x200 picture has
const PICTURE_ONLY = ['b-aspect', 'b-capture', 'b-wide', 'backdrop', 'scanmask', 'screen'];

const argument = (name) => process.argv.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1);
const NAMES = argument('--only-file') ? new Set(JSON.parse(fs.readFileSync(argument('--only-file'), 'utf8'))) : null;
const RECORD = argument('--record');
// what the page that is open has asked for, and what the check that runs has asked for, and its first request (a check that starts with a new page asks for it first)
let onPage = new Set(), asked = new Set(), firstAsked = null;
const server = await serveFolder(root, 0, { '/check.html': PAGE }, (url) => {
  firstAsked ??= url;
  if (url === '/check.html') onPage = new Set(); else { onPage.add(url.slice(1)); asked.add(url.slice(1)); }
});
const chrome = await launchChrome({ port: 9400 + Math.floor(Math.random() * 90), args: ['--disable-gpu-process-crash-limit', '--disable-domain-blocking-for-3d-apis', ...(process.argv.includes('--gl') && process.platform === 'win32' ? ['--use-angle=gl'] : [])] });
// a page that has had a real click asks before it is left (the shell's "Ask before closing"): accept, or the next navigation never ends
chrome.onEvent((event) => { if (event.method === 'Page.javascriptDialogOpening') chrome.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); });
const fresh = async () => { await chrome.navigate(`${server.url}check.html`); await chrome.waitFor(`document.readyState === 'complete' && !!document.querySelector('main')`, 10000, 'the page'); };

// the ids of the stage outside its settings model, and of the model (without the help texts)
const IDS = `(() => {
  const all = [...document.querySelectorAll('#stage [id]')].map((e) => e.id).filter((id) => id !== 'g');       // (g: the canvas of this check's own page)
  const model = [...document.querySelectorAll('#settings-model [id]')].map((e) => e.id).filter((id) => !id.startsWith('help-'));
  return { stage: all.filter((id) => !model.includes(id) && id !== 'settings-model' && !id.startsWith('help-')).sort(), model: model.sort() };
})()`;
const pixelAt = async (x, y) => {
  const png = Buffer.from((await chrome.send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: 1, height: 1, scale: 1 } })).data, 'base64');
  const data = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) if (png.toString('latin1', at + 4, at + 8) === 'IDAT') data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  return [...zlib.inflateSync(Buffer.concat(data)).subarray(1, 4)];
};
const BUILD_DOS = `(async () => { const { buildStage } = await import('/web/dom.js'); buildStage(document.querySelector('main'), { label: 'x', model: '', about: '' }); })()`;
const BUILD_CANVAS = `(async () => { const { buildStage } = await import('/web/dom.js'); buildStage(document.querySelector('main'), { canvas: document.getElementById('g'), label: 'Game', model: '', about: '' }); })()`;

const checks = {
  'the picture kind is as it was': async () => {
    await fresh();
    await chrome.evaluate(BUILD_DOS);
    // (the pictures of the stage name the local server, which has a different port each time; and the logo of About Emupedia is the Christmas one for the last twelve days of the year, and was a PNG:
    // only that it is the logo is compared, the logo's own check is below)
    const plain = (text) => text.replaceAll(server.url, 'http://SITE/').replace(/emupedia-logo(?:-xmas)?\.(?:png|svg)/g, 'emupedia-logo.IMAGE');
    const html = plain(await chrome.evaluate(`document.querySelector('#stage').outerHTML`));
    if (process.argv.includes('--snapshot')) { fs.mkdirSync(path.dirname(SNAPSHOT), { recursive: true }); fs.writeFileSync(SNAPSHOT, html); console.log(`wrote ${SNAPSHOT} (${html.length} characters)`); return; }
    if (!fs.existsSync(SNAPSHOT)) throw new Error('there is no build/stage-indexed.html: run with --snapshot on the unchanged code first');
    const was = plain(fs.readFileSync(SNAPSHOT, 'utf8'));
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
  // after a click the panel is drawn at once; what comes later is a changed switch's new state (a frame or two) and the key pictures: no pause of a fixed length
  const panelDrawn = () => Promise.race([wait(500), (async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await Promise.all([...document.querySelectorAll('#bar-panel img')].map((i) => i.decode().catch(() => {})));
  })()]);
  const open = async (label) => { [...document.querySelectorAll('#bar-panel .prow')].find((e) => { const t = e.querySelector('.rl').textContent.trim(); return t === label || (t.startsWith(label + ' (') && /\\(\\d+\\u00d7\\d+\\)$/.test(t)); }).click(); await panelDrawn(); };   // (a Scale label may say its resolution: "0.5x (960x540)")
  const back = async () => { document.querySelector('#bar-panel .prow.back').click(); await panelDrawn(); };`;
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
    menu: { sound: v.sound, game: { value: () => 'x', help: 'h', rows: (d, ui) => ui.dataRows(d) }, icons: window.__icons ?? {} },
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
    await panelDrawn();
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
checks['an import hands the game the path of each file in the ZIP file as well as its name, so that files in folders are told apart'] = async () => {
  await fresh();
  const got = await chrome.evaluate(`(async () => {
    const { buildStage } = await import('/web/dom.js');
    const { createCore } = await import('/web/core.js');
    const { createBar } = await import('/web/bar.js');
    const { makeZip } = await import('/web/zip.js');
    buildStage(document.querySelector('main'), { canvas: document.getElementById('g'), label: 'Game', model: '', about: '' });
    const core = createCore({ id: 't', canvas: document.getElementById('g') });
    const calls = { importable: [], read: null, confirm: '' };
    createBar(core, { data: {
      available: () => true, files: async () => [], accept: '.zip',
      importable: (name, path) => { calls.importable.push([name, path]); return /\\.sav$/.test(name); },
      read: async (entries) => { calls.read = entries.map((e) => [e.name, e.path]); return { lines: ['• two saved games'], later: [], unusable: [], parts: {} }; },
      apply: async () => {},
    } });
    window.confirm = (message) => { calls.confirm = message; return false; };       // (no: nothing is applied, nothing restarts)
    const bytes = new Uint8Array([74, 83, 65, 86]);
    const zip = makeZip([{ name: 'hc/valve/save/q.sav', bytes }, { name: 'dayone/valve/save/q.sav', bytes }, { name: 'readme.txt', bytes }]);
    const input = document.getElementById('pick-import');
    const transfer = new DataTransfer();
    transfer.items.add(new File([zip], 'export.zip'));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 600));
    return calls;
  })()`);
  const want = [['q.sav', 'hc/valve/save/q.sav'], ['q.sav', 'dayone/valve/save/q.sav']];
  if (JSON.stringify(got.importable.slice(0, 2)) !== JSON.stringify(want) || JSON.stringify(got.read) !== JSON.stringify(want) || !got.confirm.includes('two saved games')) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['Import data tells the game the name, the path and the size of a file, from a ZIP file and loose'] = async () => {
  await fresh();
  const got = await chrome.evaluate(`(async () => {
    const { buildStage } = await import('/web/dom.js');
    const { createCore } = await import('/web/core.js');
    const { createBar } = await import('/web/bar.js');
    const { makeZip } = await import('/web/zip.js');
    buildStage(document.querySelector('main'), { canvas: document.getElementById('g'), label: 'Game', model: '', about: '' });
    const core = createCore({ id: 't', canvas: document.getElementById('g') });
    const calls = [];
    createBar(core, { data: {
      available: () => true, files: async () => [], accept: '.zip',
      importable: (name, path, size) => { calls.push([name, path, size]); return false; },
      read: async () => ({ lines: [], later: [], unusable: [], parts: {} }),
      apply: async () => {},
    } });
    window.alert = () => {};
    const zip = makeZip([{ name: 'hc/valve/save/q.sav', bytes: new Uint8Array(4) }, { name: 'readme.txt', bytes: new Uint8Array(9) }]);
    const transfer = new DataTransfer();
    transfer.items.add(new File([zip], 'export.zip'));
    transfer.items.add(new File([new Uint8Array(3)], 'loose.sav'));
    const input = document.getElementById('pick-import');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 600));
    return calls;
  })()`);
  const want = [['q.sav', 'hc/valve/save/q.sav', 4], ['readme.txt', 'readme.txt', 9], ['loose.sav', 'loose.sav', 3]];
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}`);
};
// the same bar with a game's own key provider (web/gamekeys.js): bindings in memory, the calls it gets recorded
const BUILD_KEYS = `(async () => {
  const { buildStage } = await import('/web/dom.js');
  const { createCore } = await import('/web/core.js');
  const { createBar } = await import('/web/bar.js');
  buildStage(document.querySelector('main'), { canvas: document.getElementById('g'), label: 'Game', model: '', about: '<section class="about-block" data-about="game"><h3>G</h3></section>' });
  const core = createCore({ id: 't', canvas: document.getElementById('g') });
  window.__calls = [];
  window.__bindings = { w: '+forward', UPARROW: '+forward', SPACE: '+jump', e: '+use' };
  if (window.__withMouse) window.__bindings.MOUSE1 = '+use';
  if (window.__ownNames) Object.assign(window.__bindings, { 'Mouse Left': '+use', 'Mouse Right': '+jump', 'Mouse 4': '+forward', 'Wheel': '+forward' });
  if (window.__middle) window.__bindings['Mouse Middle'] = '+use';
  if (window.__wheel) Object.assign(window.__bindings, { MOUSE2: '+jump', MWHEELUP: '+forward' });
  if (window.__clusters) Object.assign(window.__bindings, { s: '+back', DOWNARROW: '+back', a: '+moveleft', LEFTARROW: '+left', d: '+moveright', RIGHTARROW: '+right', q: '+forward' });
  if (window.__turnKeys) Object.assign(window.__bindings, { ',': '+left', '.': '+right' });
  window.__ready = !window.__notReady;
  const keys = {
    actions: [
      { id: '+forward', label: 'Move forward', group: 'Movement' }, { id: '+jump', label: 'Jump', group: 'Movement' },
      { id: '+use', label: 'Use', group: 'Actions', help: 'Buttons and people.' },
      ...(window.__clusters ? [{ id: '+back', label: 'Move back', group: 'Movement' }, { id: '+moveleft', label: 'Step left', group: 'Movement' }, { id: '+moveright', label: 'Step right', group: 'Movement' },
        { id: '+left', label: 'Turn left', group: 'Movement' }, { id: '+right', label: 'Turn right', group: 'Movement' }] : []),
    ],
    slots: 2, live: true,
    // (a game that names its buttons its own way says which of the picture's it means: paints)
    ...(window.__ownNames ? { mouse: { buttons: [{ key: 'Mouse Left', label: 'Left mouse button', paints: 'left' }, { key: 'Mouse Right', label: 'Right mouse button', paints: 'right' }, { key: 'Mouse Middle', label: 'Middle mouse button', paints: 'middle' },
      { key: 'Mouse 4', label: 'Mouse button 4' }, { key: 'Wheel', label: 'Mouse wheel', paints: 'wheel' }] } } : {}),
    ...(window.__withMouse ? { mouse: { buttons: [{ key: 'MOUSE1', label: 'Left button' }, { key: 'MOUSE2', label: 'Right button' }, ...(window.__wheel ? [{ key: 'MOUSE3', label: 'Middle button' }, { key: 'MWHEELUP', label: 'Wheel up' }, { key: 'MWHEELDOWN', label: 'Wheel down' }] : [])] } } : {}),
    available: () => window.__ready,
    ...(window.__noCode ? {} : { code: (k) => ({ w: 'KeyW', UPARROW: 'ArrowUp', SPACE: 'Space', e: 'KeyE', q: 'KeyQ', s: 'KeyS', a: 'KeyA', d: 'KeyD', DOWNARROW: 'ArrowDown', LEFTARROW: 'ArrowLeft', RIGHTARROW: 'ArrowRight', ',': 'Comma', '.': 'Period' }[k] ?? '') }),
    fromEvent: (e) => (e.code === 'F11' ? { refused: 'F11 belongs to the browser.' } : { key: e.key.length === 1 ? e.key.toLowerCase() : e.code }),
    label: (k) => k.toUpperCase(),
    read: () => ({ ...window.__bindings }),
    bind: (key, action) => {
      if (window.__failKey === key) throw new Error(key.toUpperCase() + ' cannot be used for the game.');         // (a key the game will not take: nothing is written)
      window.__calls.push([key, action]);
      if (action === null) delete window.__bindings[key]; else window.__bindings[key] = action;
    },
    reset: () => {
      if (window.__failReset) throw new Error('F6 could not be set.');
      window.__calls.push(['reset']);
      window.__bindings = { w: '+forward', SPACE: '+jump' };
    },
  };
  window.__keys = keys;
  // (the game's parts of How to play: the keys of the movement as two clusters, as a game that knows its keys draws them, and a note for the mouse)
  const clusters = (kit) => {
    const arrow = (k) => /ARROW$/.test(k);
    const pick = (id, arrows) => { const k = kit.keysOf(id).find((x) => arrow(x) === arrows); return k ? [id, k] : null; };
    const set = (arrows, left, right) => { const e = { up: pick('+forward', arrows), down: pick('+back', arrows), left: pick(left, arrows), right: pick(right, arrows) }; return Object.values(e).some(Boolean) ? kit.cluster(e) : ''; };
    const wasd = set(false, '+moveleft', '+moveright'), arrows = set(true, '+left', '+right');
    const turns = window.__turnKeys ? [pick('+left', false), pick('+right', false)] : [];             // (a pair of keys, drawn with kit.caps: not a cluster)
    return (wasd ? kit.row(wasd, 'WASD') : '') + (arrows ? kit.row(arrows, 'Arrows') : '') + (turns.some(Boolean) ? kit.row(kit.caps(turns), 'Turn') : '');
  };
  const howTo = { ...(window.__howTo ? { more: () => '' } : {}), ...(window.__clusters ? { keyboard: clusters } : {}), ...(window.__note ? { mouseNote: 'Move the mouse to look around.' } : {}) };
  // (a row of the game's own in Mouse controls, bar.menu.mouse.rows)
  const gamepad = { rows: (d, ui) => { window.__axis ||= 's'; d.push(ui.choiceRow({ label: 'Axis 1', value: ({ s: 'Side', f: 'Forward' })[window.__axis], help: 'h', choices: () => [['s', 'Side'], ['f', 'Forward']].map(([id, label]) => ({ label, help: 'the ' + label, checked: window.__axis === id, set: () => { window.__axis = id; } })) })); return d; } };
  const menu = { ...(Object.keys(howTo).length ? { howTo } : {}), ...(window.__gamepad ? { gamepad } : {}), ...(window.__keyboardRows ? { keyboard: { rows: (d) => { d.push({ kind: 'toggle', label: 'Builtin on-screen keyboard', value: 'Off', help: 'h', act() {} }); return d; } } } : {}), ...(window.__mouseRows ? { mouse: { rows: (d) => { d.push({ kind: 'toggle', label: 'Mouse look', value: 'On', help: 'h', act() {} }); return d; } } } : {}) };
  createBar(core, { keys, about: { label: 'About G', help: 'h' }, ...(Object.keys(menu).length ? { menu } : {}) });
})()`;
// opens the screen of the keys, and some helpers to press keys while it waits
const KEYS_SCREEN = `${ROWS}
  const press = (init) => document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  const screen = () => rows().filter((r) => !r.cls.includes('back')).map((r) => [r.cls.includes('grp') ? 'grp' : r.cls.includes('sep') ? 'sep' : r.cls.includes('note') ? 'note' : 'row', r.label, r.value]);
  const click = async (label) => { [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === label).click(); await panelDrawn(); };
  document.querySelector('#b-settings').click();
  await panelDrawn();
  await open('Controls');
  await open('Keyboard controls');
  await open('Redefine keyboard keys');`;

checks['a game with a key provider has Controls with the keys screen; one without has no Controls'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    const top = rows().filter((r) => r.cls.includes('go')).map((r) => r.label);
    await open('Controls');
    const controls = rows().filter((r) => !r.cls.includes('back')).map((r) => r.label);
    await open('Keyboard controls');
    const keyboard = rows().filter((r) => !r.cls.includes('back')).map((r) => r.label);
    window.__ready = false;                      // (the game has not got its actions yet)
    await wait(400);
    return { top, controls, keyboard, whileNotReady: rows().filter((r) => !r.cls.includes('back') && r.cls.includes('prow')).length };
  })()`);
  if (!got.top.includes('Controls') || JSON.stringify(got.controls) !== JSON.stringify(['Keyboard controls']) || JSON.stringify(got.keyboard) !== JSON.stringify(['Redefine keyboard keys'])) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['the keys screen lists the groups, each action in as many rows as it has slots, with the keys bound'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => { ${KEYS_SCREEN} return screen(); })()`);
  const want = [['grp', 'Movement', ''], ['row', 'Move forward', 'UPARROW'], ['row', 'Move forward (key 2)', 'W'], ['row', 'Move forward (key 3)', '—'], ['row', 'Jump', 'SPACE'], ['row', 'Jump (key 2)', '—'],
    ['grp', 'Actions', ''], ['row', 'Use', 'E'], ['row', 'Use (key 2)', '—'], ['sep', '', ''], ['row', 'Reset the keys', '']];
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}\n      expected ${JSON.stringify(want)}`);
};
checks['a click on a slot, then a key, binds it through the provider, and neither the key press nor the release reaches window'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => {
    ${KEYS_SCREEN}
    const seen = [];
    for (const capture of [false, true]) for (const type of ['keydown', 'keyup']) addEventListener(type, (e) => seen.push(type + ':' + e.code), capture);
    await click('Use (key 2)');
    const waiting = screen().find((r) => r[1] === 'Use (key 2)')[2];
    press({ key: 'f', code: 'KeyF' });
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'f', code: 'KeyF', bubbles: true }));
    await wait(300);
    return { waiting, seen, calls: window.__calls, now: screen().filter((r) => r[1].startsWith('Use')) };
  })()`);
  const want = { waiting: 'Press a key…', seen: [], calls: [['f', '+use']], now: [['row', 'Use', 'E'], ['row', 'Use (key 2)', 'F'], ['row', 'Use (key 3)', '—']] };
  if (JSON.stringify(got.waiting) !== JSON.stringify(want.waiting) || JSON.stringify(got.seen) !== '[]' || JSON.stringify(got.calls) !== JSON.stringify(want.calls) || JSON.stringify(got.now) !== JSON.stringify(want.now)) throw new Error(`got ${JSON.stringify(got)}\n      expected ${JSON.stringify(want)}`);
};
checks['a key that another action has is taken from it, and the screen says so'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => {
    ${KEYS_SCREEN}
    await click('Jump (key 2)');
    press({ key: 'w', code: 'KeyW' });
    await wait(300);
    const s = screen();
    return { calls: window.__calls, note: s.find((r) => r[0] === 'note'), forward: s.filter((r) => r[1].startsWith('Move forward')), jump: s.filter((r) => r[1].startsWith('Jump')) };
  })()`);
  const ok = JSON.stringify(got.calls) === JSON.stringify([['w', '+jump']]) && got.note && /W no longer does Move forward/.test(got.note[1])
    && JSON.stringify(got.forward.map((r) => r[2])) === JSON.stringify(['UPARROW', '—']) && JSON.stringify(got.jump.map((r) => r[2])) === JSON.stringify(['SPACE', 'W', '—']);
  if (!ok) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['a key the provider refuses leaves the wait open with the reason; Escape cancels it without a call'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => {
    ${KEYS_SCREEN}
    await click('Use (key 2)');
    press({ key: 'F11', code: 'F11' });
    await wait(300);
    const refused = { note: screen().find((r) => r[0] === 'note'), waiting: screen().find((r) => r[1] === 'Use (key 2)')[2], calls: window.__calls.length };
    press({ key: 'Escape', code: 'Escape' });
    await wait(300);
    return { refused, after: screen().find((r) => r[1] === 'Use (key 2)')[2], calls: window.__calls.length, stillHere: screen().some((r) => r[1] === 'Use') };
  })()`);
  const ok = got.refused.note && /F11 belongs to the browser/.test(got.refused.note[1]) && got.refused.waiting === 'Press a key…' && got.refused.calls === 0 && got.after === '—' && got.calls === 0 && got.stillHere;
  if (!ok) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['Leave this key empty unbinds the slot, and Reset the keys asks the provider'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => {
    ${KEYS_SCREEN}
    await click('Move forward');
    const offered = screen().some((r) => r[1] === 'Leave this key empty');
    await click('Leave this key empty');
    const afterClear = { calls: window.__calls.slice(), forward: screen().filter((r) => r[1].startsWith('Move forward')).map((r) => r[2]) };
    await click('Reset the keys');
    return { offered, afterClear, calls: window.__calls, jump: screen().filter((r) => r[1].startsWith('Jump')).map((r) => r[2]) };
  })()`);
  const ok = got.offered && JSON.stringify(got.afterClear.calls) === JSON.stringify([['UPARROW', null]]) && JSON.stringify(got.afterClear.forward) === JSON.stringify(['W', '—'])
    && JSON.stringify(got.calls) === JSON.stringify([['UPARROW', null], ['reset']]) && JSON.stringify(got.jump) === JSON.stringify(['SPACE', '—']);
  if (!ok) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['a key still held when it is bound keeps its repeats and its release from the game; a key held from before the wait gets its release'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => {
    ${KEYS_SCREEN}
    const seen = [];
    for (const capture of [false, true]) for (const type of ['keydown', 'keyup']) addEventListener(type, (e) => seen.push(type + ':' + e.code + (e.repeat ? ':repeat' : '')), capture);
    const key = (type, code, extra = {}) => document.dispatchEvent(new KeyboardEvent(type, { key: code.slice(-1).toLowerCase(), code, bubbles: true, cancelable: true, ...extra }));
    key('keydown', 'KeyW');                          // W is already down when the wait starts: the game saw that press
    await click('Use (key 2)');
    key('keyup', 'KeyW');                            // released during the wait: the game must get this
    key('keydown', 'KeyF');                          // bound: the game never sees it, nor its repeats, nor its release
    key('keydown', 'KeyF', { repeat: true });
    key('keydown', 'KeyF', { repeat: true });
    key('keyup', 'KeyF');
    key('keydown', 'KeyF');                          // a later press of the same key is the game's again
    const counts = {};
    for (const s of seen) counts[s] = (counts[s] || 0) + 1;
    return { counts, calls: window.__calls };
  })()`);
  // (each event that reaches window is seen by the capture spy and the bubble spy)
  const want = { counts: { 'keydown:KeyW': 2, 'keyup:KeyW': 2, 'keydown:KeyF': 2 }, calls: [['f', '+use']] };
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}\n      expected ${JSON.stringify(want)}`);
};
checks['a key the provider will not take is named by the provider, and the wait stays open'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => {
    ${KEYS_SCREEN}
    const note = () => (screen().find((r) => r[0] === 'note') || [])[1];
    window.__failKey = 'q';
    await click('Use (key 2)');
    press({ key: 'q', code: 'KeyQ' });
    await wait(300);
    const refused = { note: note(), waiting: screen().find((r) => r[1] === 'Use (key 2)')[2], calls: window.__calls.length };
    return { refused };
  })()`);
  const ok = /Q cannot be used for the game\./.test(got.refused.note) && got.refused.waiting === 'Press a key…' && got.refused.calls === 0;
  if (!ok) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['Leave this key empty and Reset the keys report a failure of the game instead of saying they worked'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => {
    ${KEYS_SCREEN}
    const note = () => (screen().find((r) => r[0] === 'note') || [])[1];
    window.__failKey = 'e';
    await click('Use');                                           // the slot that has E
    await click('Leave this key empty');
    const cleared = { note: note(), waiting: screen().find((r) => r[1] === 'Use')[2], calls: window.__calls.length };
    press({ key: 'Escape', code: 'Escape' });
    await wait(300);
    window.__failReset = true;
    await click('Reset the keys');
    return { cleared, reset: note(), calls: window.__calls.length };
  })()`);
  const ok = /E cannot be used for the game\./.test(got.cleared.note) && got.cleared.waiting === 'Press a key…' && got.cleared.calls === 0 && got.reset === 'F6 could not be set.' && got.calls === 0;
  if (!ok) throw new Error(`got ${JSON.stringify(got)}`);
};
const WITH_MOUSE = 'window.__withMouse = true;';
checks['an action with more keys than slots shows all of them and an empty row to add one'] = async () => {
  await fresh();
  await chrome.evaluate(WITH_MOUSE + BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => { ${KEYS_SCREEN} return screen().filter((r) => r[1].startsWith('Use')); })()`);
  const want = [['row', 'Use', 'E'], ['row', 'Use (key 2)', 'MOUSE1'], ['row', 'Use (key 3)', '—']];
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}\n      expected ${JSON.stringify(want)}`);
};
checks['the mouse screen lists the provider\'s buttons with their actions, and a choice binds the button through the provider'] = async () => {
  await fresh();
  await chrome.evaluate(WITH_MOUSE + BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    const click = async (label) => { [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === label).click(); await panelDrawn(); };
    const labels = () => rows().filter((r) => !r.cls.includes('back') && !r.cls.includes('sep')).map((r) => r.label + (r.value ? ' = ' + r.value : ''));
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Controls');
    const controls = labels();
    await open('Mouse controls');
    const mouseControls = labels();
    await open('Redefine mouse buttons');
    const screen = labels();
    await click('Right button');
    const choices = rows().filter((r) => !r.cls.includes('back')).map((r) => r.label + (r.cls.includes('opt') ? '' : ' (heading)'));
    await click('Jump');
    const after = { calls: window.__calls.slice(), screen: labels() };
    await click('Left button');
    await click('Nothing');
    return { controls, mouseControls, screen, choices, after, calls: window.__calls, final: labels() };
  })()`);
  const ok = JSON.stringify(got.controls) === JSON.stringify(['Mouse controls', 'Keyboard controls'])
    && JSON.stringify(got.mouseControls) === JSON.stringify(['Redefine mouse buttons'])
    && JSON.stringify(got.screen) === JSON.stringify(['Left button = Use', 'Right button = Nothing'])
    && JSON.stringify(got.choices) === JSON.stringify(['Nothing', 'Movement (heading)', 'Move forward', 'Jump', 'Actions (heading)', 'Use'])
    && JSON.stringify(got.after) === JSON.stringify({ calls: [['MOUSE2', '+jump']], screen: ['Left button = Use', 'Right button = Jump'] })
    && JSON.stringify(got.calls) === JSON.stringify([['MOUSE2', '+jump'], ['MOUSE1', null]])
    && JSON.stringify(got.final) === JSON.stringify(['Left button = Nothing', 'Right button = Jump']);
  if (!ok) throw new Error(`got ${JSON.stringify(got)}`);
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
    await panelDrawn();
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
    await panelDrawn();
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


// How to play of a game with a key provider: what is bound now, drawn with the key pictures (img.cap) where the game gives the code of a key and as text (span.cap-text) where not
const HOW_TO_PLAY = `(async () => {
  ${ROWS}
  document.querySelector('#b-settings').click();
  await panelDrawn();
  await open('How to play');
  const how = document.querySelector('#bar-panel .how');
  const caps = (li) => [...li.querySelectorAll('.caps > *')].map((c) => (c.tagName === 'IMG' ? 'img:' + c.alt : 'text:' + c.textContent.trim()));
  return {
    sections: [...how.querySelectorAll('.how-sec')].map((section) => ({
      title: section.querySelector('h3').textContent.trim(),
      rows: [...section.querySelectorAll('li')].map((li) => ({ caps: caps(li), bold: li.querySelector('b')?.textContent.trim() ?? '', what: li.querySelector('.what')?.textContent.trim() ?? '' })),
      notes: [...section.querySelectorAll('.how-note')].map((n) => n.textContent.trim()),
    })),
    mouse: how.querySelector('svg.mouse') ? { buttons: [...how.querySelectorAll('svg.mouse .mbtn')].map((e) => e.getAttribute('class')), dots: [...how.querySelectorAll('.how-list .dot')].map((e) => e.getAttribute('class')) } : null,
    text: how.textContent,
  };
})()`;

checks['a game with a key provider has How to play, with the keys as they are bound now and the key pictures where the game gives a code'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  await chrome.evaluate(`(() => { window.__keys.actions.push({ id: '+duck', label: 'Duck', group: 'Movement' }); window.__bindings.F9 = '+jump'; window.__bindings.X = '+nothing'; })()`);
  const got = await chrome.evaluate(HOW_TO_PLAY);
  const titles = got.sections.map((s) => s.title);
  const movement = got.sections.find((s) => s.title === 'Movement'), actions = got.sections.find((s) => s.title === 'Actions');
  // (the keys of an action are in the order of their names, as in the Redefine keys screen: UPARROW before W)
  const want = {
    movement: [{ caps: ['img:UPARROW', 'img:W'], what: 'Move forward' }, { caps: ['text:F9', 'img:SPACE'], what: 'Jump' }],
    actions: [{ caps: ['img:E'], what: 'Use' }],
  };
  const simple = (rows) => rows.map((r) => ({ caps: r.caps, what: r.what }));
  if (JSON.stringify(titles.slice(0, 2)) !== JSON.stringify(['Movement', 'Actions']) || titles.includes('Mouse') || !titles.includes('This page')
    || JSON.stringify(simple(movement.rows)) !== JSON.stringify(want.movement) || JSON.stringify(simple(actions.rows)) !== JSON.stringify(want.actions)
    || got.text.includes('Duck') || got.text.includes('+nothing') || got.sections.some((s) => s.rows.some((r) => r.caps.includes('text:X')))) {
    throw new Error(`got ${JSON.stringify(got.sections.map((s) => [s.title, simple(s.rows)]))}`);
  }
};
checks['How to play of a game that has not started says so, and says nothing of it once it has'] = async () => {
  await fresh();
  await chrome.evaluate('window.__howTo = true; window.__notReady = true;');
  await chrome.evaluate(BUILD_KEYS);
  const before = await chrome.evaluate(HOW_TO_PLAY);
  const after = await chrome.evaluate(`(async () => { ${ROWS} await back(); window.__ready = true; await open('How to play'); return document.querySelector('#bar-panel .how').textContent; })()`);
  if (!/has not started/.test(before.text) || /has not started/.test(after) || !/Move forward/.test(after)) throw new Error(`before ${before.text.slice(0, 200)}, after ${after.slice(0, 200)}`);
};
checks['the page section of How to play for a canvas game talks of the bar, fullscreen and leaving the page, and of no scaler'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  const on = await chrome.evaluate(HOW_TO_PLAY);
  const page = on.sections.find((s) => s.title === 'This page');
  const pageText = [page.rows.map((r) => r.caps.join(' ') + ' ' + r.what).join(' '), ...page.notes].join(' ');
  if (!/F11/.test(pageText) || !/[Ff]ullscreen/.test(pageText) || !/game bar/.test(pageText) || !/Ctrl\+W/.test(pageText) || /scaler|renderer|Num \/|Canvas 2D/i.test(on.text)) throw new Error(`got ${pageText}`);
};
checks['How to play for a canvas game does not mention leaving the page when Ask before closing is off'] = async () => {
  await fresh();
  await chrome.evaluate(`localStorage.setItem('t.leave', '0')`);
  await chrome.evaluate(BUILD_KEYS);
  const got = await chrome.evaluate(HOW_TO_PLAY);
  if (/Ctrl\+W/.test(got.text) || !/[Ff]ullscreen/.test(got.text)) throw new Error(`got ${got.text}`);
};
// from the open How to play back to the list and in again: the view is drawn when it is opened
const REOPEN_HOW_TO_PLAY = `(async () => {
  ${ROWS}
  await back();
  await open('How to play');
  const movement = [...document.querySelectorAll('#bar-panel .how-sec')].find((s) => s.querySelector('h3').textContent.trim() === 'Movement');
  return [...movement.querySelectorAll('.cap')].map((c) => (c.tagName === 'IMG' ? 'img:' + c.alt : 'text:' + c.textContent.trim()));
})()`;
checks['How to play follows a change of the bindings, and a game that gives no code gets text keys only'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_KEYS);
  const first = await chrome.evaluate(HOW_TO_PLAY);
  await chrome.evaluate(`(() => { window.__bindings.q = '+jump'; })()`);
  const again = await chrome.evaluate(REOPEN_HOW_TO_PLAY);
  await fresh();
  await chrome.evaluate('window.__noCode = true;');
  await chrome.evaluate(BUILD_KEYS);
  const plain = await chrome.evaluate(HOW_TO_PLAY);
  const imgs = plain.sections.filter((s) => s.title !== 'This page').flatMap((s) => s.rows.flatMap((r) => r.caps)).filter((c) => c.startsWith('img:'));      // (the page's own F11 is a picture whatever the game says)
  if (first.sections[0].rows.some((r) => r.caps.includes('img:Q')) || !again.includes('img:Q') || imgs.length || !plain.sections[0].rows[0].caps.includes('text:W')) {
    throw new Error(`first ${JSON.stringify(first.sections[0].rows)}, again ${JSON.stringify(again)}, plain ${JSON.stringify(plain.sections[0].rows)}`);
  }
};
checks['How to play lists the mouse buttons that do something, with what they do'] = async () => {
  await fresh();
  await chrome.evaluate(WITH_MOUSE);
  await chrome.evaluate(BUILD_KEYS);
  const got = await chrome.evaluate(HOW_TO_PLAY);
  const mouse = got.sections.find((s) => s.title === 'Mouse');
  // (a mouse button is in the Mouse section and not among the keys of its action)
  const asKey = got.sections.filter((s) => s.title !== 'Mouse').some((s) => s.rows.some((r) => r.caps.includes('text:MOUSE1')));
  if (!mouse || JSON.stringify(mouse.rows.map((r) => [r.bold, r.what])) !== JSON.stringify([['Left button', 'Use']]) || asKey) throw new Error(`got ${JSON.stringify(got.sections.map((s) => [s.title, s.rows]))}`);
};
checks['How to play draws the mouse as Raptor\'s page does: a picture with each button in the colour of what it does, the same dots in the list, and the game\'s note'] = async () => {
  await fresh();
  await chrome.evaluate(WITH_MOUSE + 'window.__wheel = true; window.__note = true;' + BUILD_KEYS);
  const got = await chrome.evaluate(HOW_TO_PLAY);
  const mouse = got.sections.find((s) => s.title === 'Mouse');
  // (the left button does Use, the right Jump, the middle one has no action of its own and is the wheel's: Move forward; a colour goes to an action, in the order of the buttons)
  const wantList = [['Left button', 'Use'], ['Right button', 'Jump'], ['Wheel up', 'Move forward']];
  if (!mouse || got.sections[0].title !== 'Mouse' || !got.mouse || JSON.stringify(got.mouse.buttons) !== JSON.stringify(['mbtn a0', 'mbtn a1', 'mbtn a2'])
    || JSON.stringify(got.mouse.dots) !== JSON.stringify(['dot a0', 'dot a1', 'dot a2']) || JSON.stringify(mouse.rows.map((r) => [r.bold, r.what])) !== JSON.stringify(wantList)
    || JSON.stringify(mouse.notes) !== JSON.stringify(['Move the mouse to look around.'])) {
    throw new Error(`got ${JSON.stringify([got.mouse, mouse])}`);
  }
};
checks['a game that names its mouse buttons its own way says which of the picture\'s buttons they paint: the middle one has the wheel\'s colour when it does nothing itself'] = async () => {
  await fresh();
  await chrome.evaluate('window.__ownNames = true; window.__note = true;' + BUILD_KEYS);
  const got = await chrome.evaluate(HOW_TO_PLAY);
  // (Use, Jump and Move forward are the first three colours; the button 4 does Move forward too, so it has that colour; the middle button does nothing, so the wheel paints its place)
  if (!got.mouse || JSON.stringify(got.mouse.buttons) !== JSON.stringify(['mbtn a0', 'mbtn a1', 'mbtn a2']) || JSON.stringify(got.mouse.dots) !== JSON.stringify(['dot a0', 'dot a1', 'dot a2', 'dot a2'])) {
    throw new Error(`got ${JSON.stringify(got.mouse)}`);
  }
};
checks['a button that paints the middle of the picture has it, and the wheel does not take it over'] = async () => {
  await fresh();
  await chrome.evaluate('window.__ownNames = true; window.__middle = true;' + BUILD_KEYS);
  const got = await chrome.evaluate(HOW_TO_PLAY);
  // (the middle button does Use again: Use is colour 0, and the picture's middle one is that, not the wheel's Move forward)
  if (!got.mouse || JSON.stringify(got.mouse.buttons) !== JSON.stringify(['mbtn a0', 'mbtn a1', 'mbtn a0'])) throw new Error(`got ${JSON.stringify(got.mouse)}`);
};
checks['the picture of the mouse leaves a button with no action in no colour'] = async () => {
  await fresh();
  await chrome.evaluate(WITH_MOUSE + BUILD_KEYS);
  const got = await chrome.evaluate(HOW_TO_PLAY);
  if (!got.mouse || JSON.stringify(got.mouse.buttons) !== JSON.stringify(['mbtn a0', 'mbtn', 'mbtn']) || JSON.stringify(got.mouse.dots) !== JSON.stringify(['dot a0'])) throw new Error(`got ${JSON.stringify(got.mouse)}`);
};
checks['How to play of a game that draws its movement as clusters has them in a Keyboard section, and lists the keys they did not draw as before'] = async () => {
  await fresh();
  await chrome.evaluate('window.__clusters = true;' + BUILD_KEYS);
  const got = await chrome.evaluate(HOW_TO_PLAY);
  const keyboard = got.sections.find((s) => s.title === 'Keyboard'), movement = got.sections.find((s) => s.title === 'Movement');
  const wantKeyboard = [
    { caps: ['text:', 'img:Q', 'text:', 'img:A', 'img:S', 'img:D'], what: 'WASD' },
    { caps: ['text:', 'img:UPARROW', 'text:', 'img:LEFTARROW', 'img:DOWNARROW', 'img:RIGHTARROW'], what: 'Arrows' },
  ];
  // (Q is a key of Move forward too and came first in the cluster: W is not in one, so it is still listed, and Jump has no cluster)
  const wantMovement = [{ caps: ['img:W'], what: 'Move forward' }, { caps: ['img:SPACE'], what: 'Jump' }];
  const simple = (rows) => rows.map((r) => ({ caps: r.caps, what: r.what }));
  if (!keyboard || !movement || JSON.stringify(got.sections.map((s) => s.title)) !== JSON.stringify(['Keyboard', 'Movement', 'Actions', 'This page'])
    || JSON.stringify(simple(keyboard.rows)) !== JSON.stringify(wantKeyboard) || JSON.stringify(simple(movement.rows)) !== JSON.stringify(wantMovement)) {
    throw new Error(`got ${JSON.stringify(got.sections.map((s) => [s.title, simple(s.rows)]))}`);
  }
};
checks['a game can draw keys of its own choice with the kit (kit.caps): they are pictures in the Keyboard section and are not listed again under their group'] = async () => {
  await fresh();
  await chrome.evaluate('window.__clusters = true; window.__turnKeys = true;' + BUILD_KEYS);
  const got = await chrome.evaluate(HOW_TO_PLAY);
  const keyboard = got.sections.find((s) => s.title === 'Keyboard'), movement = got.sections.find((s) => s.title === 'Movement');
  const simple = (rows) => rows.map((r) => ({ caps: r.caps, what: r.what }));
  // (the comma and the period turn, and were not in a cluster: they are the row Turn, with the pictures of Comma and Period, and the Movement list has only what none of the rows drew)
  const wantTurn = { caps: ['img:,', 'img:.'], what: 'Turn' };
  if (!keyboard || JSON.stringify(simple(keyboard.rows).at(-1)) !== JSON.stringify(wantTurn) || keyboard.rows.length !== 3
    || JSON.stringify(simple(movement.rows)) !== JSON.stringify([{ caps: ['img:W'], what: 'Move forward' }, { caps: ['img:SPACE'], what: 'Jump' }])) {
    throw new Error(`got ${JSON.stringify(got.sections.map((s) => [s.title, simple(s.rows)]))}`);
  }
};
checks['a place of a cluster with no key is blank, and a cluster with no key at all has no row'] = async () => {
  await fresh();
  await chrome.evaluate('window.__clusters = true;' + BUILD_KEYS);
  await chrome.evaluate(`(() => { delete window.__bindings.d; })()`);
  const blank = (await chrome.evaluate(HOW_TO_PLAY)).sections.find((s) => s.title === 'Keyboard').rows[0].caps;
  await fresh();                                                                    // (the view is drawn when it is opened: a new page for the next bindings)
  await chrome.evaluate('window.__clusters = true;' + BUILD_KEYS);
  await chrome.evaluate(`(() => { for (const k of ['s', 'a', 'd', 'q', 'w']) delete window.__bindings[k]; })()`);
  const rows = (await chrome.evaluate(HOW_TO_PLAY)).sections.find((s) => s.title === 'Keyboard')?.rows ?? [];
  if (JSON.stringify(blank) !== JSON.stringify(['text:', 'img:Q', 'text:', 'img:A', 'img:S', 'text:']) || rows.length !== 1 || rows[0].what !== 'Arrows') throw new Error(`blank ${JSON.stringify(blank)}, rows ${JSON.stringify(rows)}`);
};
checks['a game with no key provider and no INI keys has no How to play row'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_BAR);
  const got = await chrome.evaluate(`(async () => { ${ROWS} document.querySelector('#b-settings').click(); await panelDrawn(); return rows().filter((r) => r.cls.includes('go')).map((r) => r.label); })()`);
  if (got.includes('How to play')) throw new Error(`got ${got}`);
};
// a canvas shell whose bar options are given as an expression (they may hold functions); a download that the bar starts is counted and not made
const MAKE_GAME_SHELL = (barOptions) => `(async () => {
  localStorage.clear();
  const { createCanvasShell } = await import('/web/canvas-shell.js');
  window.__downloads = 0;
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) window.__downloads++; else click.call(this); };
  window.__shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, bar: ${barOptions} });
  window.__shell.show();
  window.__shell.start();
})()`;
// what the bar says in a bubble about a row of the list that is open (data-help of the row), by its label
const HELP_OF = (...labels) => `(async () => {
  ${ROWS}
  document.querySelector('#b-settings').click();
  await panelDrawn();
  const help = (label) => [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].find((e) => e.querySelector('.rl').textContent.trim() === label)?.dataset.help ?? null;
  return Object.fromEntries(${JSON.stringify(labels)}.map((l) => [l, help(l)]));
})()`;

checks['the Video and User Interface rows of a canvas shell talk of what a canvas game has, and the game\'s own texts are put over them'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_GAME_SHELL('{}'));
  const own = await chrome.evaluate(HELP_OF('Video', 'User Interface'));
  await fresh();
  await chrome.evaluate(MAKE_GAME_SHELL("{ texts: { video: 'Video of this game.', interface: 'Interface of this game.' } }"));
  const given = await chrome.evaluate(HELP_OF('Video', 'User Interface'));
  const words = /scaler|renderer|scanline|widescreen/i;
  if (!own.Video || !own['User Interface'] || words.test(own.Video) || words.test(own['User Interface']) || given.Video !== 'Video of this game.' || given['User Interface'] !== 'Interface of this game.') {
    throw new Error(`own ${JSON.stringify(own)}, given ${JSON.stringify(given)}`);
  }
};
checks['the help of Ask before closing is the bar\'s own unless the game words it, and the game\'s words are used'] = async () => {
  const help = () => chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('User Interface');
    return [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === 'Ask before closing the page').dataset.help;
  })()`);
  await fresh();
  await chrome.evaluate(MAKE_GAME_SHELL('{}'));
  const own = await help();
  await fresh();
  await chrome.evaluate(MAKE_GAME_SHELL("{ texts: { askLeave: 'The game says: ask first.' } }"));
  const given = await help();
  if (!own.includes('Ctrl+W') || !own.includes('Kept in this browser') || given !== 'The game says: ask first.') throw new Error(`own ${own}, given ${given}`);
};
checks['the Video list of a canvas shell does not end with a separator'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Video');
    return rows().filter((r) => !r.cls.includes('back')).map((r) => (r.cls.includes('sep') ? '---' : r.label));
  })()`);
  if (got.at(-1) === '---') throw new Error(`got ${JSON.stringify(got)}`);
};
checks['Export data with nothing to export says so and downloads nothing, and with something it downloads'] = async () => {
  const game = '{ data: { available: () => true, accept: ".zip", importable: () => false, read: async () => ({ lines: [], parts: {} }), apply: async () => {}, files: async () => window.__export }, menu: { game: { value: () => "", help: "h", rows: (d, ui) => ui.dataRows(d) } } }';
  const exportData = (files) => chrome.evaluate(`(async () => {
    window.__export = ${files};
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Game');
    await open('Export data');
    await wait(500);
    return { toast: document.getElementById('toast').textContent, shown: document.getElementById('toast').classList.contains('show'), downloads: window.__downloads };
  })()`);
  await fresh();
  await chrome.evaluate(MAKE_GAME_SHELL(game));
  const none = await exportData('[]');
  await fresh();
  await chrome.evaluate(MAKE_GAME_SHELL(game));
  const some = await exportData('[{ name: "a/b.txt", bytes: new Uint8Array([1, 2, 3]) }]');
  if (!/nothing to export/i.test(none.toast) || !none.shown || none.downloads !== 0 || some.downloads !== 1) throw new Error(`none ${JSON.stringify(none)}, some ${JSON.stringify(some)}`);
};
// ---- the frame counter of a game with its own canvas counts the pictures that the game draws (native.js), not the ticks of the browser: a game that is limited to 60 shows 60 on a screen of 144
const FPS_GAME = (every) => `(async () => {
  localStorage.clear();
  const { createCanvasShell } = await import('/web/canvas-shell.js');
  window.__shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false });
  window.__shell.show();
  window.__shell.start();
  // the game makes its context after the shell is made, as an engine does when it starts, and draws on every ${every}th tick of the browser
  const gl = document.getElementById('g').getContext('webgl2');
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1]), gl.STATIC_DRAW);
  window.__ticks = 0; window.__drawn = 0;
  const tick = () => { window.__ticks++; if (window.__ticks % ${every} === 0) { gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 0); window.__drawn++; } requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
})()`;
checks['the frame counter of a game with its own canvas counts the pictures the game draws, not the ticks of the browser'] = async () => {
  const run = async (every) => {
    await fresh();
    await chrome.evaluate(FPS_GAME(every));
    await sleep(3500);
    return chrome.evaluate(`({ shown: parseInt(document.getElementById('fps').textContent, 10), ticks: window.__ticks, drawn: window.__drawn })`);
  };
  const all = await run(1), third = await run(3);
  const rate = (r) => r.ticks / 3.5;                                                // (ticks of the browser a second, about, as that run's page ran: a busy machine does not hold it still)
  if (!(all.shown > rate(all) * 0.7) || !(third.shown > rate(third) * 0.2 && third.shown < rate(third) * 0.5)) throw new Error(`every tick: ${JSON.stringify(all)}, every third: ${JSON.stringify(third)}, about ${rate(all).toFixed(0)} and ${rate(third).toFixed(0)} ticks a second`);
};
checks['a game that has drawn nothing yet shows no frame rate to speak of, and the counter does not break when its canvas has no context'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_SHELL(false));
  await sleep(1800);
  const text = await chrome.evaluate(`document.getElementById('fps').textContent`);
  if (!/^\d+ fps$/.test(text.trim()) && text.trim() !== '') throw new Error(`got ${JSON.stringify(text)}`);
};

// ---- a canvas game with an Aspect ratio, a Renderer, a Frame rate and its own Brightness and Gamma (canvas-video.js, aspect.js): the rows, the shape of the picture, the filler
const MAKE_ASPECT_SHELL = (prefs = {}) => `(async () => {
  localStorage.clear();
  for (const [key, value] of Object.entries(${JSON.stringify(prefs)})) localStorage.setItem(key, value);
  const { createCanvasShell } = await import('/web/canvas-shell.js');
  window.__asked = [];
  window.__rate = [];
  window.__light = [];
  window.__lightNow = {};
  window.__shell = createCanvasShell({
    id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, aspect: true,
    picture: {
      size: (width, height) => window.__asked.push([width, height]),
      renderer: 'WebGL 2',
      frameRate: { choices: [{ value: '0', label: 'Display rate', help: 'As fast as your screen.' }, { value: '60', label: '60 fps', help: 'Sixty a second at most.' }, { value: '30', label: '30 fps', help: 'Thirty.' }], dflt: '0', set: (value) => window.__rate.push(value) },
      light: {
        brightness: { dflt: 0, get: () => window.__lightNow.brightness ?? null, set: (value) => window.__light.push(['brightness', value]) },
        gamma: { dflt: 58, get: () => window.__lightNow.gamma ?? null, set: (value) => window.__light.push(['gamma', value]) },
      },
    },
  });
  window.__shell.show();
  window.__shell.start();
  window.__shell.picture.apply();
})()`;
// the frame, the canvas and the filler as they are now, in CSS pixels
const ASPECT_STATE = `(() => {
  const frame = document.getElementById('frame'), canvas = document.getElementById('g'), filler = frame.querySelector('video.filler');
  return { frame: [frame.clientWidth, frame.clientHeight], canvas: [Math.round(canvas.getBoundingClientRect().width), Math.round(canvas.getBoundingClientRect().height)], boxed: frame.classList.contains('boxed'),
    wide: frame.classList.contains('wide'), filler: !!filler, asked: window.__asked.at(-1) ?? null, label: document.getElementById('b-aspect').getAttribute('aria-label'),
    pressed: document.getElementById('b-wide').getAttribute('aria-pressed'), shape: document.getElementById('shape').value, saved: localStorage.getItem('t.aspect') };
})()`;
const CHOOSE_ASPECT = (value) => `(async () => { const s = document.getElementById('shape'); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); await new Promise((r) => setTimeout(r, 400)); })()`;

checks['a canvas game with an Aspect ratio, a Renderer, a Frame rate and its own Brightness and Gamma has them in the Video section in Raptor\'s order, and the Renderer shows its name and cannot be opened'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Video');
    const list = [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].filter((e) => !e.classList.contains('back'));
    return list.map((e) => ({ label: (e.querySelector('.rl') || e).textContent.trim(), value: e.querySelector('.rv')?.textContent.trim() ?? '', disabled: e.getAttribute('aria-disabled') === 'true', icon: !!e.querySelector('.ico svg') }));
  })()`);
  const labels = got.map((r) => r.label);
  const renderer = got.find((r) => r.label === 'Renderer'), rate = got.find((r) => r.label === 'Frame rate'), shape = got.find((r) => r.label === 'Aspect ratio');
  if (JSON.stringify(labels) !== JSON.stringify(['Renderer', 'Frame rate', 'Aspect ratio', 'Scale', 'Scaler', 'Effects', 'Brightness', 'Gamma', 'Performance mode'])
    || renderer.value !== 'WebGL 2' || !renderer.disabled || rate.value !== 'Display rate' || shape.value !== 'Stretch to fill' || got.some((r) => !r.icon)) {       // (every row has its icon, as in Raptor's list)
    throw new Error(`got ${JSON.stringify(got)}`);
  }
};
checks['the Interface list of a canvas game with an Aspect ratio has Widescreen filler, and one without has none'] = async () => {
  const interfaceRows = () => chrome.evaluate(`(async () => { ${ROWS} document.querySelector('#b-settings').click(); await panelDrawn(); await open('User Interface'); return rows().filter((r) => !r.cls.includes('back') && !r.cls.includes('sep')).map((r) => r.label); })()`);
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  const withAspect = await interfaceRows();
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  const without = await interfaceRows();
  if (!withAspect.includes('Widescreen filler') || without.includes('Widescreen filler')) throw new Error(`with ${JSON.stringify(withAspect)}, without ${JSON.stringify(without)}`);
};
checks['the bar of a canvas game with an Aspect ratio has the Aspect ratio and Widescreen filler buttons, and one without has neither'] = async () => {
  const buttons = () => chrome.evaluate(`['b-aspect', 'b-wide', 'b-capture'].map((id) => !!document.getElementById(id))`);
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  const withAspect = await buttons();
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  const without = await buttons();
  if (JSON.stringify(withAspect) !== '[true,true,false]' || JSON.stringify(without) !== '[false,false,false]') throw new Error(`with ${JSON.stringify(withAspect)}, without ${JSON.stringify(without)}`);
};
checks['Stretch to fill is the start: the canvas is the whole frame, and the game is not asked for a size at Full until something changes it'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  await sleep(300);
  const now = await chrome.evaluate(ASPECT_STATE);
  if (now.boxed || now.canvas[0] !== now.frame[0] || now.canvas[1] !== now.frame[1] || now.asked !== null || now.shape !== 'fill' || now.label !== 'Aspect ratio: Stretch to fill') throw new Error(`got ${JSON.stringify(now)}`);
};
checks['a 4:3 Aspect ratio puts the canvas at that shape in the middle of the frame, asks the game for that size, keeps the choice, and Stretch to fill takes it all back'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  await chrome.evaluate(CHOOSE_ASPECT('4:3'));
  const boxed = await chrome.evaluate(ASPECT_STATE);
  const [fw, fh] = boxed.frame, [cw, ch] = boxed.canvas;
  const wantW = Math.min(fw, fh * 4 / 3), wantH = Math.min(fh, fw * 3 / 4);
  const ok = boxed.boxed && Math.abs(cw - wantW) <= 1 && Math.abs(ch - wantH) <= 1 && Math.abs(boxed.asked?.[0] - Math.round(wantW)) <= 1 && Math.abs(boxed.asked?.[1] - Math.round(wantH)) <= 1
    && boxed.saved === '4:3' && boxed.label === 'Aspect ratio: 4:3 (original)';
  await chrome.evaluate(CHOOSE_ASPECT('fill'));
  const back = await chrome.evaluate(ASPECT_STATE);
  if (!ok || back.boxed || back.canvas[0] !== back.frame[0] || back.canvas[1] !== back.frame[1] || back.asked?.[0] !== back.frame[0] || back.asked?.[1] !== back.frame[1] || back.saved !== 'fill') {
    throw new Error(`boxed ${JSON.stringify(boxed)} (wanted ${wantW} x ${wantH}), back ${JSON.stringify(back)}`);
  }
};
checks['the Aspect ratio button of the bar goes through the choices, and a saved choice shows from the start'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  const seen = [];
  for (let i = 0; i < 5; i++) {
    await chrome.evaluate(`document.getElementById('b-aspect').click()`);
    seen.push((await chrome.evaluate(ASPECT_STATE)).shape);
  }
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL({ 't.aspect': '16:9' }));
  await sleep(300);
  const saved = await chrome.evaluate(ASPECT_STATE);
  if (JSON.stringify(seen) !== JSON.stringify(['4:3', '16:10', '16:9', '21:9', 'fill']) || !saved.boxed || saved.shape !== '16:9' || saved.label !== 'Aspect ratio: 16:9') throw new Error(`seen ${JSON.stringify(seen)}, saved ${JSON.stringify(saved)}`);
};
checks['Widescreen filler fills the bars with a blurred copy of the game while the picture has a shape of its own, and not at Stretch to fill'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  await chrome.evaluate(`document.getElementById('b-wide').click()`);
  const stretchOn = await chrome.evaluate(ASPECT_STATE);
  await chrome.evaluate(CHOOSE_ASPECT('4:3'));
  const shapedOn = await chrome.evaluate(ASPECT_STATE);
  await chrome.evaluate(`document.getElementById('b-wide').click()`);
  const shapedOff = await chrome.evaluate(ASPECT_STATE);
  const saved = await chrome.evaluate(`localStorage.getItem('t.wide')`);
  if (stretchOn.filler || stretchOn.pressed !== 'true' || !shapedOn.filler || !shapedOn.wide || shapedOff.filler || shapedOff.pressed !== 'false' || saved !== '0') {
    throw new Error(`stretch ${JSON.stringify(stretchOn)}, shaped ${JSON.stringify(shapedOn)}, off ${JSON.stringify(shapedOff)}, saved ${saved}`);
  }
};
checks['the Frame rate choice is kept and given to the game at once, and a kept one is given when the game is up; one that is not a choice is the default'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  await chrome.evaluate(`(() => { const s = document.getElementById('smooth'); s.value = '30'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const now = await chrome.evaluate(`({ rate: window.__rate, saved: localStorage.getItem('t.framerate') })`);
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL({ 't.framerate': '60' }));
  const kept = await chrome.evaluate(`({ rate: window.__rate, shown: document.getElementById('smooth').value })`);
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL({ 't.framerate': 'bogus' }));
  const bad = await chrome.evaluate(`({ rate: window.__rate, shown: document.getElementById('smooth').value })`);
  if (JSON.stringify(now) !== JSON.stringify({ rate: ['0', '30'], saved: '30' }) || JSON.stringify(kept) !== JSON.stringify({ rate: ['60'], shown: '60' }) || JSON.stringify(bad) !== JSON.stringify({ rate: ['0'], shown: '0' })) {
    throw new Error(`now ${JSON.stringify(now)}, kept ${JSON.stringify(kept)}, bad ${JSON.stringify(bad)}`);
  }
};
checks['Brightness and Gamma are the game\'s own: they start at what the game has (its default when it has none), every move goes to the game, and no filter is put over the picture'] = async () => {
  await fresh();
  await chrome.evaluate('window.__x = 1;');
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  const start = await chrome.evaluate(`({ b: document.getElementById('brightness').value, g: document.getElementById('gamma').value })`);
  await chrome.evaluate(`(() => { for (const [id, value] of [['brightness', '40'], ['gamma', '75']]) { const s = document.getElementById(id); s.value = value; s.dispatchEvent(new Event('input', { bubbles: true })); } })()`);
  const moved = await chrome.evaluate(`({ light: window.__light, bright: document.getElementById('frame').classList.contains('bright') })`);
  // (a game that has numbers of its own: the sliders start there)
  await fresh();
  await chrome.evaluate(`localStorage.clear(); window.__preset = true;`);
  await chrome.evaluate(MAKE_ASPECT_SHELL().replace('window.__lightNow = {};', 'window.__lightNow = { brightness: 25, gamma: 80 };'));
  const had = await chrome.evaluate(`({ b: document.getElementById('brightness').value, g: document.getElementById('gamma').value })`);
  if (JSON.stringify(start) !== JSON.stringify({ b: '0', g: '58' }) || JSON.stringify(moved) !== JSON.stringify({ light: [['brightness', 40], ['gamma', 75]], bright: false }) || JSON.stringify(had) !== JSON.stringify({ b: '25', g: '80' })) {
    throw new Error(`start ${JSON.stringify(start)}, moved ${JSON.stringify(moved)}, had ${JSON.stringify(had)}`);
  }
};
checks['refreshing the game\'s values sets Brightness, Gamma and the volumes from the game again'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  await chrome.evaluate(`window.__lightNow = { brightness: 60, gamma: 10 }; window.__shell.refreshVolumes();`);
  const now = await chrome.evaluate(`({ b: document.getElementById('brightness').value, g: document.getElementById('gamma').value })`);
  if (JSON.stringify(now) !== JSON.stringify({ b: '60', g: '10' })) throw new Error(`got ${JSON.stringify(now)}`);
};
checks['the Brightness and Gamma sliders of the Video list are as wide as each other and begin at the same place (their labels are as wide, as the three volumes\' are)'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Video');
    const bars = [...document.querySelectorAll('#bar-panel .prange')];
    const box = (row, selector) => { const r = row.querySelector(selector).getBoundingClientRect(); return { left: r.left, width: r.width }; };
    return bars.map((row) => ({ label: row.querySelector('.rl').textContent.trim(), name: box(row, '.rl'), slider: box(row, 'input'), value: box(row, '.rv') }));
  })()`);
  const [b, g] = [got.find((r) => r.label === 'Brightness'), got.find((r) => r.label === 'Gamma')];
  const same = (x, y) => Math.abs(x.left - y.left) < 0.5 && Math.abs(x.width - y.width) < 0.5;        // (half a pixel: the two icons are not the same width to the last decimal)
  if (!b || !g || !same(b.slider, g.slider) || !same(b.name, g.name) || !same(b.value, g.value) || !(b.slider.width > 100)) {
    throw new Error(`got ${JSON.stringify(got)}`);
  }
};
// the rows that have a button in the game bar have the drawing of that button: Aspect ratio, Widescreen filler, Capture mouse on click and Master (the speaker, not crossed out)
const BUTTON_ROWS = [['b-aspect', 'ratio', 'Aspect ratio'], ['b-wide', 'wide', 'Widescreen filler'], ['b-capture', 'capture', 'Capture mouse on click'], ['b-sound', 'volume', 'Master']];
checks['the icons of the rows that have a button in the game bar are the drawings of the buttons (dom.js): Aspect ratio, Widescreen filler, Capture mouse on click and Master'] = async () => {
  const dom = fs.readFileSync(path.join(root, 'web', 'dom.js'), 'utf8'), bar = fs.readFileSync(path.join(root, 'web', 'bar.js'), 'utf8');
  const button = (id) => {
    const found = new RegExp(`id="${id}"[^>]*><svg [^>]*>(.*?)</svg>`).exec(dom);
    if (!found) throw new Error(`no button ${id} in dom.js`);
    return found[1].replace(/<g class="ic-off">.*?<\/g>/, '').replace(/<\/?g[^>]*>/g, '');
  };
  const icon = (name) => {
    const found = new RegExp(`^  ${name}: '(.*?)',`, 'm').exec(bar);
    if (!found) throw new Error(`no icon ${name} in bar.js`);
    return found[1];
  };
  const named = (label, name) => new RegExp(`'${label}': '${name}'`).test(bar);
  const bad = BUTTON_ROWS.filter(([id, name, label]) => button(id) !== icon(name) || (label !== 'Master' && !named(label, name)));
  if (bad.length) throw new Error(`not the button's drawing: ${bad.map((b) => b[2]).join(', ')}`);
};
checks['the Game section has a generic game icon, a pixel invader, and neither the plane of the first game that had one nor a die (which says chance); the plane stays in the table, for the game that names it'] = async () => {
  const bar = fs.readFileSync(path.join(root, 'web', 'bar.js'), 'utf8');
  if (!/'Game': 'invader'/.test(bar) || !/^  invader: '/m.test(bar) || /'Game': 'jet'/.test(bar) || /^  dice: '/m.test(bar)) throw new Error('the Game row has no invader, or the plane or the die is its icon');
  if (!/^  jet: '/m.test(bar)) throw new Error('the plane is not in the table of icons: Raptor names it for its About row');
};
checks['a game can name an icon of the table for a row of its own: the About row of the game gets the plane when the game says so, and has none when it does not'] = async () => {
  const aboutIcon = async (icons) => {
    await fresh();
    await chrome.evaluate(`window.__icons = ${JSON.stringify(icons)};` + BUILD_BAR);
    return chrome.evaluate(`(async () => { ${ROWS} document.querySelector('#b-settings').click(); await panelDrawn(); await open('About'); return [...document.querySelectorAll('#bar-panel .prow')].filter((e) => !e.classList.contains('back')).map((e) => [e.querySelector('.rl').textContent.trim(), e.querySelector('.ico svg path')?.getAttribute('d')?.slice(0, 12) ?? null]); })()`);
  };
  const named = await aboutIcon({ 'About G': 'jet' }), plain = await aboutIcon({});
  if (JSON.stringify(named) !== JSON.stringify([['About G', 'M12 2.5l1.8 '], ['About Emupedia', named[1][1]]]) || !named[1][1] || plain[0][1] !== null) throw new Error(`named ${JSON.stringify(named)}, plain ${JSON.stringify(plain)}`);
};
checks['the Game section has the icon of the game\'s About row when the game names one, the generic invader when it names none (or one the table lacks), and what the game names for Game itself first'] = async () => {
  const gameIcon = async (icons) => {
    await fresh();
    await chrome.evaluate(`window.__icons = ${JSON.stringify(icons)};` + BUILD_BAR);
    return chrome.evaluate(`(async () => {
      ${ROWS}
      const d = (row) => row?.querySelector('.ico svg path')?.getAttribute('d')?.slice(0, 12) ?? null;
      document.querySelector('#b-settings').click();
      await panelDrawn();
      const top = d([...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === 'Game'));
      await open('Game');
      return [top, d(document.querySelector('#bar-panel .prow.back'))];
    })()`);
  };
  const JET = 'M12 2.5l1.8 ', INVADER = 'M5.35 4.4h1.', LAMBDA = 'M6.9 2.5V5.5';
  const named = await gameIcon({ 'About G': 'jet' }), plain = await gameIcon({}), lacking = await gameIcon({ 'About G': 'nosuchicon' }), own = await gameIcon({ 'About G': 'jet', Game: 'lambda' });
  const want = (d) => JSON.stringify([d, d]);
  if (JSON.stringify(named) !== want(JET) || JSON.stringify(plain) !== want(INVADER) || JSON.stringify(lacking) !== want(INVADER) || JSON.stringify(own) !== want(LAMBDA)) {
    throw new Error(`named ${JSON.stringify(named)}, plain ${JSON.stringify(plain)}, lacking ${JSON.stringify(lacking)}, own ${JSON.stringify(own)}`);
  }
};
checks['the Aspect ratio, Widescreen filler and Master rows show the drawing of their buttons, and no other row of their lists has the same'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    const drawn = (svg) => svg.innerHTML.replace(/<g class="ic-off">.*?<\\/g>/, '').replace(/<\\/?g[^>]*>/g, '');
    const of = (id) => drawn(document.querySelector('#' + id + ' svg'));
    const out = [];
    document.querySelector('#b-settings').click();
    await panelDrawn();
    for (const [section, label, id] of [['Video', 'Aspect ratio', 'b-aspect'], ['User Interface', 'Widescreen filler', 'b-wide'], ['Sound', 'Master', 'b-sound']]) {
      await open(section);
      const lines = [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].filter((r) => r.querySelector('.ico svg'));
      const row = lines.find((r) => r.querySelector('.rl').textContent.trim() === label);
      out.push({ label, same: !!row && drawn(row.querySelector('.ico svg')) === of(id), unique: lines.filter((r) => r !== row && drawn(r.querySelector('.ico svg')) === of(id)).length === 0 });
      await back();
    }
    return out;
  })()`);
  if (got.some((r) => !r.same || !r.unique)) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['a game that moves its own Brightness and Gamma (light.watch) has the sliders of the settings panel follow it while the game runs, not while one is held, and not after it stopped'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL().replace('light: {', 'light: { watch: 40,'));
  const panel = () => chrome.evaluate(`[...document.querySelectorAll('#bar-panel .prange')].filter((r) => /^(Brightness|Gamma)$/.test(r.querySelector('.rl').textContent.trim())).map((r) => [r.querySelector('input').value, r.querySelector('.rv').textContent])`);
  const model = () => chrome.evaluate(`[document.getElementById('brightness').value, document.getElementById('gamma').value]`);
  await chrome.evaluate(`(async () => { ${ROWS} document.querySelector('#b-settings').click(); await panelDrawn(); await open('Video'); })()`);
  const start = await model();
  // the game's own Video options moved them
  await chrome.evaluate(`window.__lightNow = { brightness: 60, gamma: 10 };`);
  await sleep(400);
  const followed = { model: await model(), panel: await panel() };
  // a slider that is held is not moved under the pointer
  await chrome.evaluate(`document.querySelector('#bar-panel .prange input').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));`);
  await chrome.evaluate(`window.__lightNow = { brightness: 90, gamma: 10 };`);
  await sleep(400);
  const held = await panel();
  await chrome.evaluate(`window.dispatchEvent(new PointerEvent('pointerup'));`);
  await sleep(400);
  const let_go = await panel();
  // the game has stopped: nothing is read from it
  await chrome.evaluate(`window.__shell.stop(); window.__lightNow = { brightness: 5, gamma: 5 };`);
  await sleep(300);
  const after = await model();
  if (JSON.stringify(start) !== JSON.stringify(['0', '58']) || JSON.stringify(followed) !== JSON.stringify({ model: ['60', '10'], panel: [['60', '60%'], ['10', '10%']] })
    || JSON.stringify(held) !== JSON.stringify([['60', '60%'], ['10', '10%']]) || JSON.stringify(let_go) !== JSON.stringify([['90', '90%'], ['10', '10%']]) || JSON.stringify(after) !== JSON.stringify(['90', '10'])) {
    throw new Error(`start ${JSON.stringify(start)}, followed ${JSON.stringify(followed)}, held ${JSON.stringify(held)}, let go ${JSON.stringify(let_go)}, after the stop ${JSON.stringify(after)}`);
  }
};
checks['a game without light.watch is not read from again behind the sliders (they change when the page says so)'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  await chrome.evaluate(`window.__lightNow = { brightness: 60, gamma: 10 };`);
  await sleep(400);
  const got = await chrome.evaluate(`[document.getElementById('brightness').value, document.getElementById('gamma').value]`);
  if (JSON.stringify(got) !== JSON.stringify(['0', '58'])) throw new Error(`got ${JSON.stringify(got)}`);
};

// a game with three volumes of its own, which it can move itself (the in-game Audio screen of Half-Life): window.__volNow has what it has now, window.__vol what the sliders sent it
const MAKE_VOLUME_SHELL = (watch) => `(async () => {
  localStorage.clear();
  const { createCanvasShell } = await import('/web/canvas-shell.js');
  window.__vol = [];
  window.__volNow = { sfx: 70, music: 100, suit: 25 };
  const volume = (id, label, dflt) => ({ id, label, help: 'h', dflt, get: () => window.__volNow[id] ?? null, set: (value) => window.__vol.push([id, value]) });
  window.__shell = createCanvasShell({
    id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false,
    volumes: [volume('music', 'Music', 100), volume('sfx', 'Sound FX', 70), volume('suit', 'Suit voice', 25)],
    ${watch ? `volumesWatch: ${watch},` : ''}
  });
  window.__shell.show();
  window.__shell.start();
})()`;
checks['a game that moves its own volumes (volumesWatch) has the Sound rows of the settings panel follow it while the game runs, not while one is held, and not after it stopped, and never sends them back'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VOLUME_SHELL(40));
  const panel = () => chrome.evaluate(`[...document.querySelectorAll('#bar-panel .prange')].filter((r) => r.querySelector('.rl').textContent.trim() !== 'Master').map((r) => [r.querySelector('.rl').textContent.trim(), r.querySelector('input').value, r.querySelector('.rv').textContent])`);
  const model = () => chrome.evaluate(`['vol-music', 'vol-sfx', 'vol-suit'].map((id) => document.getElementById(id).value)`);
  await chrome.evaluate(`(async () => { ${ROWS} document.querySelector('#b-settings').click(); await panelDrawn(); await open('Sound'); })()`);
  const start = { model: await model(), panel: await panel() };
  // the game's own Audio screen moved two of them
  await chrome.evaluate(`window.__volNow = { sfx: 35, music: 100, suit: 80 };`);
  await sleep(400);
  const followed = { model: await model(), panel: await panel() };
  // a slider that is held is not moved under the pointer
  const sfxRow = `[...document.querySelectorAll('#bar-panel .prange')].find((r) => r.querySelector('.rl').textContent.trim() === 'Sound FX')`;
  await chrome.evaluate(`${sfxRow}.querySelector('input').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));`);
  await chrome.evaluate(`window.__volNow = { sfx: 90, music: 100, suit: 80 };`);
  await sleep(400);
  const held = await panel();
  await chrome.evaluate(`window.dispatchEvent(new PointerEvent('pointerup'));`);
  await sleep(400);
  const let_go = await panel();
  const sent = await chrome.evaluate(`window.__vol`);
  // the game has stopped: nothing is read from it
  await chrome.evaluate(`window.__shell.stop(); window.__volNow = { sfx: 5, music: 5, suit: 5 };`);
  await sleep(300);
  const after = await model();
  const rows = (music, sfx, suit) => [['Music', String(music), music + '%'], ['Sound FX', String(sfx), sfx + '%'], ['Suit voice', String(suit), suit + '%']];
  const ok = JSON.stringify(start) === JSON.stringify({ model: ['100', '70', '25'], panel: rows(100, 70, 25) })
    && JSON.stringify(followed) === JSON.stringify({ model: ['100', '35', '80'], panel: rows(100, 35, 80) })
    && JSON.stringify(held) === JSON.stringify(rows(100, 35, 80)) && JSON.stringify(let_go) === JSON.stringify(rows(100, 90, 80))
    && JSON.stringify(sent) === '[]' && JSON.stringify(after) === JSON.stringify(['100', '90', '80']);
  if (!ok) throw new Error(`start ${JSON.stringify(start)}, followed ${JSON.stringify(followed)}, held ${JSON.stringify(held)}, let go ${JSON.stringify(let_go)}, sent ${JSON.stringify(sent)}, after the stop ${JSON.stringify(after)}`);
};
checks['a game without volumesWatch is not read from again behind the volume sliders (they change when the page says so)'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VOLUME_SHELL(0));
  await chrome.evaluate(`window.__volNow = { sfx: 35, music: 10, suit: 80 };`);
  await sleep(400);
  const got = await chrome.evaluate(`['vol-music', 'vol-sfx', 'vol-suit'].map((id) => document.getElementById(id).value)`);
  if (JSON.stringify(got) !== JSON.stringify(['100', '70', '25'])) throw new Error(`got ${JSON.stringify(got)}`);
};

// ---- the mouse capture of a game that locks the pointer itself (options.capture, capture.js): the pointer lock is stubbed, and each request that reaches the browser is recorded with its element and options
// (rows: the game adds a row of its own to Mouse controls, bar.menu.mouse.rows)
const MAKE_CAPTURE_SHELL = (capture, rows = false) => `(async () => {
  localStorage.clear();
  window.__locks = [];
  Element.prototype.requestPointerLock = function (options) { window.__locks.push([this.id, JSON.stringify(options ?? null)]); return Promise.resolve(); };
  const { createCanvasShell } = await import('/web/canvas-shell.js');
  window.__shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, ${capture ? 'capture: true,' : ''}${rows ? " bar: { menu: { mouse: { rows: (d) => { d.push({ kind: 'toggle', label: 'Mouse look', value: 'On', help: 'h', act() {} }); return d; } } } }," : ''} });
  window.__shell.show();
  window.__shell.start();
})()`;
checks['a game with options.capture has the Capture mouse button in its bar and, in Controls, Mouse controls with Capture mouse on click and Raw input, switched on; one without has neither'] = async () => {
  const look = async () => chrome.evaluate(`(async () => {
    ${ROWS}
    const button = document.getElementById('b-capture');
    document.querySelector('#b-settings').click();
    await panelDrawn();
    const top = rows().filter((r) => r.cls.includes('go')).map((r) => r.label);
    let controls = [], inControls = [];
    const listed = () => rows().filter((r) => !r.cls.includes('back') && !r.cls.includes('sep')).map((r) => [r.label, r.cls.includes('on') || r.value]);
    if (top.includes('Controls')) { await open('Controls'); inControls = listed().map(([label]) => label); if (inControls.includes('Mouse controls')) { await open('Mouse controls'); controls = listed(); } }
    return { button: button ? button.getAttribute('aria-pressed') : null, controls, inControls, switchOn: document.getElementById('b-autocapture')?.getAttribute('aria-pressed') ?? null };
  })()`);
  await fresh();
  await chrome.evaluate(MAKE_CAPTURE_SHELL(true));
  const withIt = await look();
  await fresh();
  await chrome.evaluate(MAKE_CAPTURE_SHELL(false));
  const without = await look();
  if (withIt.button !== 'false' || withIt.switchOn !== 'true' || JSON.stringify(withIt.inControls) !== JSON.stringify(['Mouse controls']) || JSON.stringify(withIt.controls.map(([label]) => label)) !== JSON.stringify(['Raw input', 'Capture mouse on click'])) throw new Error(`with: ${JSON.stringify(withIt)}`);
  if (without.button !== null || without.switchOn !== null || without.controls.length || without.inControls.length) throw new Error(`without: ${JSON.stringify(without)}`);
};
// Mouse controls, in Controls, opened with the clicks of a player: the row labelled label is clicked
const MOUSE_CLICK = (label) => `(async () => {
  ${ROWS}
  document.querySelector('#b-settings').click();
  await panelDrawn();
  await open('Controls');
  await open('Mouse controls');
  const before = [...document.querySelectorAll('#bar-panel .prow:not(.back)')].map((e) => e.querySelector('.rl').textContent.trim() + (e.getAttribute('aria-checked') === 'true' ? ' on' : ''));
  [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === ${JSON.stringify(label)}).click();
  await panelDrawn();
  const after = [...document.querySelectorAll('#bar-panel .prow:not(.back)')].map((e) => e.querySelector('.rl').textContent.trim() + (e.getAttribute('aria-checked') === 'true' ? ' on' : ''));
  document.querySelector('#b-settings').click();
  return { before, after };
})()`;
checks['Raw input, in Mouse controls, is on until it is turned off: the game\'s lock and the Capture mouse button ask for the ordinary lock then (unadjustedMovement false), and it is kept as rawinput and off when the page is opened again'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_CAPTURE_SHELL(true));
  const locks = () => chrome.evaluate('window.__locks.splice(0)');
  const game = () => chrome.evaluate(`document.getElementById('g').requestPointerLock()`);
  await game();
  const on = await locks();
  const rowsSeen = await chrome.evaluate(MOUSE_CLICK('Raw input'));
  await game();
  const off = await locks();
  await chrome.evaluate(`document.getElementById('b-capture').click()`);
  const button = await locks();
  const kept = await chrome.evaluate(`localStorage.getItem('t.rawinput')`);
  await fresh();                                                       // (the same browser, a new page: what was kept stays)
  const again = await chrome.evaluate(`(async () => {
    window.__locks = [];
    Element.prototype.requestPointerLock = function (options) { window.__locks.push([this.id, JSON.stringify(options ?? null)]); return Promise.resolve(); };
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, capture: true });
    await document.getElementById('g').requestPointerLock();
    return window.__locks.splice(0);
  })()`);
  const raw = '{"unadjustedMovement":true}', ordinary = '{"unadjustedMovement":false}';
  const ok = JSON.stringify(on) === JSON.stringify([['g', raw]]) && JSON.stringify(rowsSeen.before) === JSON.stringify(['Raw input on', 'Capture mouse on click on']) && JSON.stringify(rowsSeen.after) === JSON.stringify(['Raw input', 'Capture mouse on click on'])
    && JSON.stringify(off) === JSON.stringify([['g', ordinary]]) && JSON.stringify(button) === JSON.stringify([['g', ordinary]]) && kept === '0' && JSON.stringify(again) === JSON.stringify([['g', ordinary]]);
  if (!ok) throw new Error(`on ${JSON.stringify(on)}, rows ${JSON.stringify(rowsSeen)}, off ${JSON.stringify(off)}, the button ${JSON.stringify(button)}, kept ${kept}, opened again ${JSON.stringify(again)}`);
};
checks['the rows that the game adds to Mouse controls (bar.menu.mouse.rows) come first, then Raw input and Capture mouse on click; a game that has only those has Mouse controls, in Controls, with them'] = async () => {
  const list = async () => chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Controls');
    const inControls = rows().filter((r) => !r.cls.includes('back')).map((r) => r.label);
    await open('Mouse controls');
    return { inControls, mouse: [...document.querySelectorAll('#bar-panel .prow:not(.back)')].map((e) => e.querySelector('.rl').textContent.trim()), separators: document.querySelectorAll('#bar-panel .sep').length };
  })()`);
  await fresh();
  await chrome.evaluate(MAKE_CAPTURE_SHELL(true, true));
  const both = await list();
  await fresh();
  await chrome.evaluate(MAKE_CAPTURE_SHELL(false, true));
  const only = await list();
  if (JSON.stringify(both) !== JSON.stringify({ inControls: ['Mouse controls'], mouse: ['Mouse look', 'Raw input', 'Capture mouse on click'], separators: 0 }) || JSON.stringify(only) !== JSON.stringify({ inControls: ['Mouse controls'], mouse: ['Mouse look'], separators: 0 })) throw new Error(`with the capture ${JSON.stringify(both)}, without ${JSON.stringify(only)}`);
};
checks['Capture mouse on click lets the game\'s requests for the pointer lock through, raw, and off holds them back; the Capture mouse button locks, raw, either way'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_CAPTURE_SHELL(true));
  const locks = () => chrome.evaluate('window.__locks.splice(0)');
  const game = () => chrome.evaluate(`document.getElementById('g').requestPointerLock()`);
  await game();
  const on = await locks();
  await chrome.evaluate(`document.getElementById('b-autocapture').click()`);
  await game();
  const off = await locks();
  const kept = await chrome.evaluate(`localStorage.getItem('t.autocapture')`);
  await chrome.evaluate(`document.getElementById('b-capture').click()`);
  const button = await locks();
  await game();
  const after = await locks();
  await chrome.evaluate(`document.getElementById('b-autocapture').click()`);
  await game();
  const back = await locks();
  const raw = '{"unadjustedMovement":true}';
  const ok = JSON.stringify(on) === JSON.stringify([['g', raw]]) && off.length === 0 && kept === '0' && JSON.stringify(button) === JSON.stringify([['g', raw]]) && after.length === 0
    && JSON.stringify(back) === JSON.stringify([['g', raw]]);
  if (!ok) throw new Error(`on ${JSON.stringify(on)}, off ${JSON.stringify(off)} (kept ${kept}), the button ${JSON.stringify(button)}, the game after it ${JSON.stringify(after)}, on again ${JSON.stringify(back)}`);
};
checks['the setting Capture mouse on click that was turned off is off when the page is opened again'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_CAPTURE_SHELL(true));
  await chrome.evaluate(`document.getElementById('b-autocapture').click()`);
  const pref = await chrome.evaluate(`localStorage.getItem('t.autocapture')`);
  await fresh();                                                       // (the same browser, a new page: what was kept stays)
  const state = await chrome.evaluate(`(async () => {
    window.__locks = [];
    Element.prototype.requestPointerLock = function (options) { window.__locks.push([this.id, JSON.stringify(options ?? null)]); return Promise.resolve(); };
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, capture: true });
    await document.getElementById('g').requestPointerLock();
    return { switchOn: document.getElementById('b-autocapture').getAttribute('aria-pressed'), locks: window.__locks.length };
  })()`);
  if (pref !== '0' || state.switchOn !== 'false' || state.locks !== 0) throw new Error(`kept ${pref}, then ${JSON.stringify(state)}`);
};

// ---- the display rate in the name of its choice of the Frame rate list, as Raptor's list says "Smooth (display rate, 144 fps)"
const MAKE_RATE_SHELL = `(async () => {
  localStorage.clear();
  const { createCanvasShell } = await import('/web/canvas-shell.js');
  window.__rate = [];
  const choice = (value, label, display = false) => ({ value, label, help: 'Frames.', display });
  window.__shell = createCanvasShell({
    id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false,
    picture: { size() {}, frameRate: { choices: [choice('30', '30 fps'), choice('60', '60 fps'), choice('0', 'Display rate', true)], dflt: '0', set: (value) => window.__rate.push(value) } },
  });
  window.__shell.show();
  window.__shell.start();
  window.__shell.picture.apply();
})()`;
checks['the display-rate choice of the Frame rate list says the rate of the screen once the game runs, in its list and in the row, and the others keep their names'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_RATE_SHELL);
  await chrome.waitFor(`/^Display rate \\(\\d+ fps\\)$/.test(document.querySelector('#smooth option[value="0"]').textContent)`, 20000, 'the rate of the screen in the name');
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Video');
    const row = [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === 'Frame rate');
    const names = [...document.querySelectorAll('#smooth option')].map((o) => o.textContent);
    return { value: row.querySelector('.rv').textContent.trim(), names };
  })()`);
  const hz = /\((\d+) fps\)/.exec(got.names[2])?.[1];
  if (!hz || got.value !== `Display rate (${hz} fps)` || got.names[0] !== '30 fps' || got.names[1] !== '60 fps') throw new Error(`got ${JSON.stringify(got)}`);
  // the game stops: the name is not changed any more (the page has stopped looking)
  await chrome.evaluate(`window.__shell.stop(); window.__before = document.querySelector('#smooth option[value="0"]').textContent;`);
  await sleep(1500);
  const same = await chrome.evaluate(`document.querySelector('#smooth option[value="0"]').textContent === window.__before`);
  if (!same) throw new Error('the name changed after the game stopped');
};
checks['a Frame rate list without a display-rate choice is left as it is'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL());
  await sleep(2500);
  const names = await chrome.evaluate(`[...document.querySelectorAll('#smooth option')].map((o) => o.textContent)`);
  if (JSON.stringify(names) !== JSON.stringify(['Display rate', '60 fps', '30 fps'])) throw new Error(`got ${JSON.stringify(names)}`);
};

// ---- the audit: a canvas game that gives everything a full one can (a picture size, volumes, key bindings with mouse buttons, data, a Game section, Forget data) against the mapping
// table of the design (2026-12-07-games-with-their-own-canvas-design.md): every row the table keeps is there, every row it marks "not built" is not
const FULL_SHELL = `(async () => {
  localStorage.clear();
  const { createCanvasShell } = await import('/web/canvas-shell.js');
  const bindings = { w: '+forward', MOUSE1: '+attack' };
  window.__shell = createCanvasShell({
    id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false,
    picture: { size() {} },
    volumes: [{ id: 'sfx', label: 'Sound effects', help: 'h', dflt: 70, get: () => 70, set() {} }, { id: 'music', label: 'Music', help: 'h', dflt: 100, get: () => 100, set() {} }],
    keys: {
      actions: [{ id: '+forward', label: 'Move forward', group: 'Movement' }, { id: '+attack', label: 'Primary attack', group: 'Actions' }], slots: 2, live: true,
      mouse: { buttons: [{ key: 'MOUSE1', label: 'Left mouse button' }] }, available: () => true, fromEvent: (e) => ({ key: e.key }), label: (k) => k, read: () => ({ ...bindings }), bind() {}, reset() {}, code: () => '',
    },
    forget: { confirm: 'Forget everything?', clear: async () => {} },
    bar: {
      about: { label: 'About G', help: 'h' },
      data: { available: () => true, accept: '.zip', importable: () => false, read: async () => ({ lines: [], parts: {} }), apply: async () => {}, files: async () => [] },
      menu: { game: { value: () => '', help: 'Saved games and settings.', rows: (d, ui) => ui.dataRows(d) } },
    },
  });
  window.__shell.show();
  window.__shell.start();
})()`;

checks['the rows of a full canvas game are the rows of the mapping table: those it keeps are there, those it marks not built are not'] = async () => {
  await fresh();
  await chrome.evaluate(FULL_SHELL);
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    const labels = () => rows().filter((r) => !r.cls.includes('back') && !r.cls.includes('sep') && !r.cls.includes('grp') && !r.cls.includes('note')).map((r) => r.label);
    const out = { top: rows().filter((r) => r.cls.includes('go')).map((r) => r.label), sections: {} };
    for (const name of ['Game', 'Video', 'Sound', 'Controls', 'User Interface']) { await open(name); out.sections[name] = labels(); await back(); }
    return out;
  })()`);
  // the rows the table keeps (Fullscreen, Master volume and mute and the bar's own buttons are in the bar itself, not in the panel)
  const want = {
    top: ['Game', 'Video', 'Sound', 'Controls', 'User Interface', 'How to play', 'About'],
    sections: {
      Game: ['Export data', 'Import data…', 'Forget data'],
      Video: ['Scale', 'Scaler', 'Effects', 'Brightness', 'Performance mode'],
      Sound: ['Master', 'Sound effects', 'Music'],
      Controls: ['Mouse controls', 'Keyboard controls'],
      'User Interface': ['FPS counter', 'UI Scale', 'Vertical volume slider', 'Bar position', 'Minimal game bar', 'Minimal bar corner', 'Keep game bar visible', 'Ask before closing the page'],
    },
  };
  // the rows it marks "not built": the scale of the 320x200 picture, the renderer, the frame rate, the sub-pixel scroll, the shape, the widescreen filler, steering, touch, Capture mouse
  const notBuilt = ['Renderer', 'Frame rate', 'Sub-pixel scroll', 'Aspect ratio', 'Widescreen filler', 'Steer with', 'Touch controls', 'Capture mouse', 'Capture mouse on click', 'Scanlines'];
  const all = [...got.top, ...Object.values(got.sections).flat()];
  const present = notBuilt.filter((label) => all.includes(label));
  if (JSON.stringify(got) !== JSON.stringify(want) || present.length) throw new Error(`got ${JSON.stringify(got)}\n      expected ${JSON.stringify(want)}\n      rows that are marked not built and are there: ${JSON.stringify(present)}`);
};
checks['the remapping rows have the icons that the game names: an action in each of its rows, a mouse button and the head of its list, and Leave this key empty'] = async () => {
  await fresh();
  await chrome.evaluate(FULL_SHELL.replace("label: 'Move forward', group: 'Movement' }", "label: 'Move forward', group: 'Movement', icon: 'up' }").replace("label: 'Primary attack', group: 'Actions' }", "label: 'Primary attack', group: 'Actions', icon: 'target' }").replace("label: 'Left mouse button' }", "label: 'Left mouse button', icon: 'mouseL' }"));
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    const drawing = (e) => e?.querySelector('.ico svg')?.innerHTML ?? null;
    const row = (label) => [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl')?.textContent.trim() === label);
    const out = {};
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Controls');
    await open('Keyboard controls');
    await open('Redefine keyboard keys');
    out.keys = ['Move forward', 'Move forward (key 2)', 'Primary attack'].map((label) => drawing(row(label)));
    row('Move forward').click();
    await panelDrawn();
    out.empty = drawing(row('Leave this key empty'));
    row('Leave this key empty').click();
    await panelDrawn();
    await back(); await back();
    await open('Mouse controls');
    await open('Redefine mouse buttons');
    out.button = drawing(row('Left mouse button'));
    row('Left mouse button').click();
    await panelDrawn();
    out.head = drawing(document.querySelector('#bar-panel .prow.back'));
    return out;
  })()`);
  const [forward, second, attack] = got.keys;
  if (!forward || forward !== second || !attack || attack === forward || !got.empty || !got.button || got.head !== got.button) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['the cleanEdge settings rows have icons, the colour among them'] = async () => {
  await fresh();
  await chrome.evaluate(`(async () => {
    localStorage.clear();
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    const rows = (d) => { d.push({ kind: 'toggle', label: 'Slopes', value: 'On', act() {} }, { kind: 'range', label: 'Line width', min: 0, max: 2, step: 1, get: () => 1, set() {} }, { kind: 'colour', label: 'Highest colour', get: () => '#ffffff', set() {} }); return d; };
    const shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, bar: { menu: { game: { value: () => '', help: 'h', rows } } } });
    shell.show();
    shell.start();
  })()`);
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Game');
    return [...document.querySelectorAll('#bar-panel .prow:not(.back), #bar-panel .prange')].map((e) => [e.querySelector('.rl').textContent.trim(), !!e.querySelector('.ico svg')]);
  })()`);
  if (JSON.stringify(got) !== JSON.stringify([['Slopes', true], ['Line width', true], ['Highest colour', true]])) throw new Error(`got ${JSON.stringify(got)}`);
};
// the sliders of a page: what a game builds itself (raw rows, no class, an icon or none, a short name or a long one) is the same size as the shell's own (Master)
const LONG_NAME = 'Vertical sensitivity of the mouse and the way it turns the view';
const LONGER_NAME = 'Another name that is much too long for a slider and that has no help text';
checks['every slider of a page is the same size: it starts and ends at the same place, whatever the rows are called, whether they have an icon, and without a class of their own'] = async () => {
  await fresh();
  await chrome.evaluate(`(async () => {
    localStorage.clear();
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    const range = (label, help = 'h') => ({ kind: 'range', label, min: 0, max: 100, step: 1, dflt: 100, live: true, ...(help ? { help } : {}), get: () => 100, set() {}, fmt: (v) => Math.round(v) + '%' });
    const sound = (d) => { d.push(range('Music'), range('Sound FX'), range('Suit voice')); return d; };
    const game = (d) => { d.push(range('Mouse sensitivity'), range(${JSON.stringify(LONG_NAME)}, 'How fast the mouse turns the view.'), range('Field of view'), range(${JSON.stringify(LONGER_NAME)}, '')); return d; };
    const shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, bar: { menu: { sound, game: { value: () => '', help: 'h', rows: game }, icons: { Music: 'note', 'Sound FX': 'sparkles', 'Field of view': 'eye' } } } });
    shell.show();
    shell.start();
  })()`);
  const seen = async (section) => chrome.evaluate(`(async () => {
    ${ROWS}
    if (!document.querySelector('#bar-panel .back')) { document.querySelector('#b-settings').click(); await panelDrawn(); } else { await back(); }
    await open(${JSON.stringify(section)});
    await wait(200);
    return [...document.querySelectorAll('#bar-panel .prange')].map((r) => {
      const i = r.querySelector('input').getBoundingClientRect(), l = r.querySelector('.rl'), size = parseFloat(getComputedStyle(l).fontSize);
      return { label: l.textContent.trim(), left: Math.round(i.left * 2) / 2, width: Math.round(i.width * 2) / 2, em: Math.round((l.clientWidth / size) * 100) / 100, size, ellipsis: getComputedStyle(l).textOverflow, clipped: l.scrollWidth > l.clientWidth + 1, icon: !!r.querySelector('.ico') };
    });
  })()`);
  const bubbleOf = async (name) => chrome.evaluate(`(async () => {
    const row = [...document.querySelectorAll('#bar-panel .prange')].find((r) => r.querySelector('.rl').textContent.trim() === ${JSON.stringify(name)});
    row.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 600));
    const tip = document.querySelector('.tip-float');
    return { on: tip.classList.contains('on'), label: tip.querySelector('.tip-label')?.textContent ?? null, help: tip.querySelector('.tip-help')?.textContent ?? null };
  })()`);
  const sound = await seen('Sound');
  if (JSON.stringify(sound.map((r) => r.label)) !== JSON.stringify(['Master', 'Music', 'Sound FX', 'Suit voice'])) throw new Error('Sound: the sliders are ' + JSON.stringify(sound));
  const game = await seen('Game');
  if (JSON.stringify(game.map((r) => r.label)) !== JSON.stringify(['Mouse sensitivity', LONG_NAME, 'Field of view', LONGER_NAME])) throw new Error('Game: the sliders are ' + JSON.stringify(game));
  for (const [section, got] of [['Sound', sound], ['Game', game]]) {
    if (new Set(got.map((r) => r.left + '+' + r.width)).size !== 1) throw new Error(section + ': the sliders differ in where they start and how wide they are: ' + JSON.stringify(got));
    if (got.some((r) => !r.icon)) throw new Error(section + ': a slider has no icon column, so it would start earlier than the others: ' + JSON.stringify(got));
  }
  if (sound.some((r) => r.clipped)) throw new Error('Sound: a short name is cut: ' + JSON.stringify(sound));
  // a name that is too long ends in an ellipsis, and the column stops at 9em, so that the slider keeps its room (at most 2em less than where every name is short)
  if (game.some((r) => r.em > 9.05)) throw new Error('Game: the label column is wider than 9em: ' + JSON.stringify(game));
  if (game.map((r) => r.clipped).join() !== 'false,true,false,true' || game.some((r) => r.clipped && r.ellipsis !== 'ellipsis')) throw new Error('Game: only the two long names should be cut, with an ellipsis: ' + JSON.stringify(game));
  if (game[0].width < sound[0].width - 2.1 * game[0].size) throw new Error('Game: the sliders lost more than 2em to the names: ' + game[0].width + ' against ' + sound[0].width);
  // the bubble has the whole name, and the help text where the row has one
  const withHelp = await bubbleOf(LONG_NAME), without = await bubbleOf(LONGER_NAME);
  if (!withHelp.on || withHelp.label !== LONG_NAME || withHelp.help !== 'How fast the mouse turns the view.') throw new Error('the bubble of a cut name with help: ' + JSON.stringify(withHelp));
  if (!without.on || without.label !== LONGER_NAME || without.help !== null) throw new Error('the bubble of a cut name without help: ' + JSON.stringify(without));
};
checks['the way back stays at the top of a long list while it is scrolled, nothing shows above it, and a row that the keyboard goes to is not under it'] = async () => {
  await fresh();
  await chrome.evaluate(`(async () => {
    localStorage.clear();
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    const rows = (d) => { for (let i = 1; i <= 30; i++) d.push({ kind: 'action', label: 'Row ' + i, act() {} }); return d; };
    const shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, bar: { menu: { game: { value: () => '', help: 'h', rows } } } });
    shell.show();
    shell.start();
  })()`);
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Game');
    const panel = document.querySelector('#bar-panel'), head = () => panel.querySelector('.prow.back');
    const inBack = (y) => !!document.elementFromPoint(panel.getBoundingClientRect().left + panel.clientWidth / 2, y)?.closest('.prow.back');
    const out = { scrolls: panel.scrollHeight > panel.clientHeight + 100 };
    const at = () => { const r = panel.getBoundingClientRect(), h = head().getBoundingClientRect(); return { top: h.top - (r.top + panel.clientTop), left: h.left - (r.left + panel.clientLeft) }; };
    out.rest = Math.abs(at().top - at().left) <= 1;
    panel.scrollTop = panel.scrollHeight;
    await wait(200);
    const p = panel.getBoundingClientRect(), b = head().getBoundingClientRect();
    out.offset = Math.round(b.top - (p.top + panel.clientTop));
    out.onTop = inBack(p.top + panel.clientTop + 1) && inBack(b.top + b.height / 2);
    const bg = getComputedStyle(head()).backgroundColor; out.solid = bg !== 'transparent' && !bg.endsWith(', 0)');
    const first = [...panel.querySelectorAll('.prow:not(.back)')][0];
    first.scrollIntoView({ block: 'nearest' });
    await wait(200);
    out.clear = first.getBoundingClientRect().top >= head().getBoundingClientRect().bottom - 1;
    panel.scrollTop = panel.scrollHeight;
    await wait(100);
    head().click();
    await panelDrawn();
    out.went = !panel.querySelector('.prow.back');
    return out;
  })()`);
  if (!got.scrolls || !got.rest || got.offset !== 0 || !got.onTop || !got.solid || !got.clear || !got.went) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['a highlighted row scrolled under the way back shows nowhere, not even at its rounded corners, and the scroll bar of the panel is thin'] = async () => {
  await fresh();
  await chrome.evaluate(`(async () => {
    localStorage.clear();
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    const rows = (d) => { for (let i = 1; i <= 30; i++) d.push({ kind: 'action', label: 'Row ' + i, act() {} }); return d; };
    const shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, bar: { menu: { game: { value: () => '', help: 'h', rows } } } });
    shell.show();
    shell.start();
  })()`);
  const corners = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Game');
    const panel = document.querySelector('#bar-panel');
    panel.scrollTop = 200;
    await wait(100);
    const head = panel.querySelector('.prow.back').getBoundingClientRect();
    // the row that lies under the top of the way back is drawn in red, as a highlighted one is in the accent
    const under = [...panel.querySelectorAll('.prow:not(.back)')].find((e) => { const r = e.getBoundingClientRect(); return r.top <= head.top + 1 && r.bottom > head.top + 12; });
    if (!under) { panel.scrollTop += 20; await wait(100); }
    const row = under || [...panel.querySelectorAll('.prow:not(.back)')].find((e) => { const r = e.getBoundingClientRect(); return r.top <= head.top + 1 && r.bottom > head.top + 12; });
    row.style.transition = 'none';
    row.style.background = 'rgb(255, 0, 0)';
    await wait(300);
    return { found: !!row, points: [[head.left + 1, head.top + 1], [head.right - 2, head.top + 1]], thin: getComputedStyle(panel).scrollbarWidth };
  })()`);
  const seen = [];
  for (const [x, y] of corners.points) seen.push(await pixelAt(x, y));
  const red = seen.filter(([r, g]) => r > 180 && g < 90);
  if (!corners.found || red.length || corners.thin !== 'thin') throw new Error(`got ${JSON.stringify({ ...corners, seen })}`);
};
checks['the descriptions of the scalers and screen effects say what each one does, not who made it, where it comes from or when'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_DOS);
  const found = await chrome.evaluate(`(async () => {
    const texts = [];
    const take = (root) => texts.push(...[...root.querySelectorAll('[title], [data-help]')].flatMap((e) => [e.getAttribute('title'), e.dataset.help].filter(Boolean)));
    for (const id of ['scaling', 'scale', 'effect']) take(document.querySelector('#' + id).closest('label').parentNode.querySelector('#' + id).closest('label'));
    for (const id of ['scaling', 'scale', 'effect']) texts.push(document.querySelector('#' + id).closest('label').title);
    const video = await import('/web/canvas-video.js');
    const holder = document.createElement('div');
    holder.innerHTML = video.canvasVideoModel({ picture: true });
    take(holder.querySelector('#effect').closest('label'));
    take(holder.querySelector('#scaling').closest('label'));
    texts.push(holder.querySelector('#effect').closest('label').title);
    const names = ['Johnston', 'Mazzoleni', 'Sp00kyFox', 'guest(r)', 'Hawkynt', 'crashGG', 'McGuire', 'Gagiu', 'Kreed', 'Medina', 'Schickel', 'Stepin', 'Hyllian', 'Zenju', 'Joshua Street', 'Welsh', 'Scognamiglio', 'Xenowhirl', 'torcado', 'Feck', 'Kopf', 'Lischinski', 'Themaister', 'cgwg', 'Lottes', 'Hogan',
      'SameBoy', 'AdvanceMAME', 'ScummVM', 'DOSBox', 'Snes9x', 'FNES', 'PixelFilterJS', 'Pixel Studio', 'oldest'];
    const dated = texts.filter((text) => /(^|[^0-9x])(19|20)[0-9]{2}([^0-9x]|$)/.test(text)).map((text) => text.slice(0, 40));
    return { texts: texts.length, named: names.filter((name) => texts.some((text) => text.includes(name))), dated, empty: texts.filter((text) => text.length < 8).length };
  })()`);
  if (found.texts < 120 || found.named.length || found.dated.length || found.empty) throw new Error(`got ${JSON.stringify(found)}`);
};
checks['FSR 1 enlarges the picture with smooth edges and leaves the flat colours as they are'] = async () => {
  await fresh();
  await chrome.evaluate(`(async () => {
    localStorage.clear();
    window.__errors = [];
    addEventListener('error', (e) => window.__errors.push(e.message));
    const { buildStage } = await import('/web/dom.js');
    const g = document.getElementById('g');
    g.width = 200; g.height = 112;
    const c = g.getContext('2d');
    // black above a diagonal, white below it, and a red and a mid grey patch: flat colours around a slanted edge
    c.fillStyle = '#000'; c.fillRect(0, 0, 200, 112);
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, 112); c.lineTo(200, 20); c.lineTo(200, 112); c.fill();
    c.fillStyle = '#c00000'; c.fillRect(10, 10, 40, 30);
    c.fillStyle = '#808080'; c.fillRect(70, 10, 40, 30);
    // a slanted yellow stripe on dark grey: nothing past those two colours may come of it (a halo along the edge would)
    c.fillStyle = '#202020'; c.fillRect(126, 1, 73, 43);
    c.fillStyle = '#808000'; c.beginPath(); c.moveTo(134, 36); c.lineTo(186, 8); c.lineTo(194, 14); c.lineTo(142, 40); c.fill();
    buildStage(document.querySelector('main'), { canvas: g, label: 'G', model: '', about: '' });
    document.getElementById('stage').hidden = false;
    const frame = document.getElementById('frame');
    frame.style.cssText = 'width: 800px; height: 448px; min-width: 0';
    window.__problems = [];
    const { createDisplay } = await import('/web/display.js');
    window.__display = createDisplay({ frame, source: g, keepBuffer: true, onProblem: (m) => window.__problems.push(m) });
    window.__display.show('fsr');
  })()`);
  await chrome.waitFor(`window.__display.copies >= 3`, 15000, 'three copies');
  const got = await chrome.evaluate(`(() => {
    const d = document.querySelector('#frame canvas.display');
    const gl = d.getContext('webgl2');
    // the whole picture is read once (a read for each pixel waits for the graphics card every time: 30,000 of them took eight seconds)
    const all = new Uint8Array(d.width * d.height * 4);
    gl.readPixels(0, 0, d.width, d.height, gl.RGBA, gl.UNSIGNED_BYTE, all);
    // (x, y) as on the screen, from the top left: the display's rows go from the bottom
    const px = (x, y) => { const i = ((d.height - 1 - y) * d.width + x) * 4; return [all[i], all[i + 1], all[i + 2]]; };
    let edge = 0;
    for (let x = 0; x < d.width; x++) { const [v] = px(x, 300); if (v > 40 && v < 215) edge++; }
    let halos = 0;
    for (let y = 28; y < 152; y += 1) for (let x = 528; x < 776; x += 1) { const [r, g, b] = px(x, y); if (r > 131 || g > 131 || b > 35 || r < 29 || g < 29) halos++; }
    return { halos, size: [d.width, d.height], white: px(760, 420), black: px(480, 20), red: px(120, 100), grey: px(360, 100), edge, errors: window.__errors, problems: window.__problems };
  })()`);
  const near = (p, q) => p.every((v, i) => Math.abs(v - q[i]) <= 3);
  if (got.problems.length || got.errors.length || !near(got.white, [255, 255, 255]) || !near(got.black, [0, 0, 0]) || !near(got.red, [192, 0, 0]) || !near(got.grey, [128, 128, 128]) || got.edge < 1 || got.halos) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['a canvas game that can take a size has a Scaler list: FSR 1 draws at any Scale, the other scalers for a smaller picture, and a screen effect comes first'] = async () => {
  await fresh();
  await chrome.evaluate(`(async () => {
    localStorage.clear();
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    const g = document.getElementById('g');
    const c = g.getContext('2d');
    const paint = () => { c.fillStyle = '#ff0000'; c.fillRect(0, 0, g.width, g.height); requestAnimationFrame(paint); };
    requestAnimationFrame(paint);
    window.__shell = createCanvasShell({ id: 't', canvas: g, stage: { label: 'Game' }, sdl: false, picture: { size(w, h) { g.width = w; g.height = h; } } });
    window.__shell.show();
    window.__shell.start();
    document.getElementById('frame').style.cssText = 'width: 800px; height: 448px; min-width: 0';
    window.__shell.picture.apply();
  })()`);
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    const out = {};
    const pick = async (id, value) => { const select = document.getElementById(id); select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); await wait(700); };
    const shows = () => document.getElementById('frame').classList.contains('effect');
    document.querySelector('#b-settings').click(); await panelDrawn(); await open('Video');
    out.rows = rows().filter((r) => !r.cls.includes('back') && !r.cls.includes('sep')).map((r) => r.label + ' ' + r.value).slice(0, 2);
    document.querySelector('#b-settings').click(); await panelDrawn();
    await pick('scaling', 'fsr');
    out.atFull = shows();
    await pick('scaling', 'xbr');
    out.otherAtFull = shows();
    await pick('scaling', 'fsr');
    await pick('picturesize', '2');
    out.smaller = shows();
    await pick('effect', 'grayscale');
    const d = () => { const canvas = document.querySelector('#frame canvas.display'); const gl = canvas.getContext('webgl2'); const a = new Uint8Array(4); gl.readPixels(canvas.width >> 1, canvas.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a); return [a[0], a[1], a[2]]; };
    out.effectDraws = shows();
    await pick('effect', 'off');
    out.back = shows();
    await pick('scaling', 'pixel');
    out.pixel = shows();
    out.kept = localStorage.getItem('t.scaling');
    return out;
  })()`);
  const want = { rows: ['Scale 1x', 'Scaler Pixelated (nearest)'], atFull: true, otherAtFull: false, smaller: true, effectDraws: true, back: true, pixel: false, kept: 'pixel' };
  got.rows = got.rows.map((r) => r.replace(/ [(][0-9×]+[)]$/, ''));
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}`);
};
// the scaler lists of the two kinds of game: the families and their values
const SCALER_LISTS = `(async () => {
  const { buildStage } = await import('/web/dom.js');
  const main = document.querySelector('main');
  buildStage(main, { label: 'x', model: '', about: '' });
  const read = (select) => [...select.children].map((e) => e.tagName === 'OPTGROUP' ? { family: e.label, values: [...e.children].map((o) => o.value) } : { value: e.value });
  const picture = read(main.querySelector('#scaling'));
  const video = await import('/web/canvas-video.js');
  const holder = document.createElement('div');
  holder.innerHTML = video.canvasVideoModel({ picture: true });
  const select = holder.querySelector('#scaling');
  const texts = [...select.querySelectorAll('optgroup, option')].map((e) => e.dataset.help + ' ' + (e.tagName === 'OPTION' ? e.textContent : ''));
  const shaders = await import('/web/scaler-shaders.js'), passes = await import('/web/scaler-passes.js');
  const unknown = [...select.querySelectorAll('option')].map((o) => o.value).filter((v) => v !== 'pixel' && !(v in shaders.SCALER_IDS) && !passes.passDefinition(v));
  return { picture, canvas: read(select), worded: texts.filter((t) => /GPU renderer|Any Scale|320x200|[(]GPU|The default[.]/.test(t) && !t.startsWith('Nearest')).map((t) => t.slice(0, 80)), unknown, settings: holder.querySelectorAll('#ce-slopes, #ce-width, #ce-color').length };
})()`;
checks['a canvas game has the GPU scalers of the 320x200 game, family for family, without the ways of the browser, Depixelizing and the words about renderers and factors'] = async () => {
  await fresh();
  const got = await chrome.evaluate(SCALER_LISTS);
  const want = [{ value: 'pixel' }, ...got.picture.filter((e) => e.family && e.family !== 'Native' && e.family !== 'Vector')];
  if (JSON.stringify(got.canvas) !== JSON.stringify(want) || got.worded.length || got.unknown.length || got.settings !== 3) throw new Error(`got ${JSON.stringify({ canvas: got.canvas.length, want: want.length, worded: got.worded, unknown: got.unknown, settings: got.settings })}`);
};
checks['every scaler in the list of a canvas game draws its picture on the display, a flat colour staying itself'] = async () => {
  await fresh();
  const values = (await chrome.evaluate(SCALER_LISTS)).canvas.flatMap((e) => e.values ?? [e.value]).filter((v) => v !== 'pixel');
  await fresh();
  await chrome.evaluate(`(async () => {
    localStorage.clear();
    const { buildStage } = await import('/web/dom.js');
    const g = document.getElementById('g');
    g.width = 80; g.height = 50;
    const c = g.getContext('2d');
    c.fillStyle = '#c02020'; c.fillRect(0, 0, 80, 50);
    c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(50, 50); c.lineTo(80, 10); c.lineTo(80, 50); c.fill();
    buildStage(document.querySelector('main'), { canvas: g, label: 'G', model: '', about: '' });
    document.getElementById('stage').hidden = false;
    const frame = document.getElementById('frame');
    frame.style.cssText = 'width: 160px; height: 100px; min-width: 0';
    window.__problems = [];
    const { createDisplay } = await import('/web/display.js');
    window.__display = createDisplay({ frame, source: g, keepBuffer: true, onProblem: (m) => window.__problems.push(m) });
  })()`);
  const bad = [];
  for (const name of values) {
    const start = await chrome.evaluate(`window.__display.copies`);
    await chrome.evaluate(`window.__display.show(${JSON.stringify(name)})`);
    try { await chrome.waitFor(`window.__display.copies >= ${start} + 3 || window.__problems.length`, 90000, name); } catch { bad.push(`${name}: drew nothing`); continue; }
    const got = await chrome.evaluate(`(() => { const d = document.querySelector('#frame canvas.display'); const gl = d.getContext('webgl2'); const a = new Uint8Array(4); gl.readPixels(30, d.height - 1 - 20, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a); return { px: [a[0], a[1], a[2]], problems: window.__problems.splice(0) }; })()`);
    // (Bilinear+ with gamma makes the first pixel of every four 14/16 as bright, and the one read is such a one)
    const flat = name === 'bilinearplusgamma' ? [168, 28, 28] : [192, 32, 32];
    if (got.problems.length || got.px.some((v, i) => Math.abs(v - flat[i]) > 6)) bad.push(`${name}: ${JSON.stringify(got)}`);
  }
  if (values.length < 50 || bad.length) throw new Error(`${values.length} scalers; ${bad.slice(0, 8).join(' | ')}`);
};
checks['cleanEdge in a canvas game has its settings under its family, and they are kept'] = async () => {
  await fresh();
  await chrome.evaluate(`(async () => {
    localStorage.clear();
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    const shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, picture: { size() {} } });
    shell.show();
    shell.start();
  })()`);
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click(); await panelDrawn(); await open('Video'); await open('Scaler'); await open('RotSprite and cleanEdge');
    const labels = [...document.querySelectorAll('#bar-panel .prow:not(.back), #bar-panel .prange')].map((e) => e.querySelector('.rl').textContent.trim());
    await open('Slopes');
    return { labels, kept: localStorage.getItem('t.ce-slopes') };
  })()`);
  if (JSON.stringify(got) !== JSON.stringify({ labels: ['RotSprite, 8x', 'Fast RotSprite, 3x', 'cleanEdge', 'Slopes', 'Line width', 'Highest colour'], kept: '0' })) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['FSR 1 at the size of the picture only sharpens it, within the colours beside each pixel, and leaves flat areas as they are'] = async () => {
  await fresh();
  await chrome.evaluate(`(async () => {
    localStorage.clear();
    const { buildStage } = await import('/web/dom.js');
    const g = document.getElementById('g');
    g.width = 200; g.height = 112;
    const c = g.getContext('2d');
    // a soft edge: flat at 64, up through 80, 128 and 176, flat at 192
    for (let x = 0; x < 200; x++) { const v = x < 100 ? 64 : x === 100 ? 80 : x === 101 ? 128 : x === 102 ? 176 : 192; c.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; c.fillRect(x, 0, 1, 112); }
    buildStage(document.querySelector('main'), { canvas: g, label: 'G', model: '', about: '' });
    document.getElementById('stage').hidden = false;
    const frame = document.getElementById('frame');
    frame.style.cssText = 'width: 200px; height: 112px; min-width: 0; min-height: 0';
    window.__problems = [];
    const { createDisplay } = await import('/web/display.js');
    window.__display = createDisplay({ frame, source: g, keepBuffer: true, onProblem: (m) => window.__problems.push(m) });
    window.__display.show('fsr');
  })()`);
  await chrome.waitFor(`window.__display.copies >= 3`, 15000, 'three copies');
  const got = await chrome.evaluate(`(() => {
    const d = document.querySelector('#frame canvas.display'), gl = d.getContext('webgl2');
    const px = (x) => { const a = new Uint8Array(4); gl.readPixels(x, 50, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a); return a[0]; };
    return { size: [d.width, d.height], row: [50, 100, 101, 102, 150].map(px), problems: window.__problems };
  })()`);
  const [low, below, middle, above, high] = got.row;
  if (got.problems.length || got.size[0] !== 200 || low !== 64 || high !== 192 || below > 78 || below < 64 || above < 178 || above > 192 || Math.abs(middle - 128) > 2) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['Redefine mouse buttons comes last in Mouse controls, after a separator, when there is anything above it, and has none when it is alone'] = async () => {
  const seen = async (prefix) => {
    await fresh();
    await chrome.evaluate(prefix + BUILD_KEYS);
    return chrome.evaluate(`(async () => {
      ${ROWS}
      document.querySelector('#b-settings').click();
      await panelDrawn();
      await open('Controls');
      await open('Mouse controls');
      return [...document.querySelectorAll('#bar-panel .prow:not(.back), #bar-panel .sep')].map((e) => e.classList.contains('sep') ? '---' : e.querySelector('.rl').textContent.trim());
    })()`);
  };
  const withRows = await seen(WITH_MOUSE + 'window.__mouseRows = true;');
  const alone = await seen(WITH_MOUSE);
  if (JSON.stringify(withRows) !== JSON.stringify(['Mouse look', '---', 'Redefine mouse buttons']) || JSON.stringify(alone) !== JSON.stringify(['Redefine mouse buttons'])) throw new Error(`with a row above it ${JSON.stringify(withRows)}, alone ${JSON.stringify(alone)}`);
};
checks['Controls is Mouse controls, Keyboard controls, Touch controls and Gamepad controls, in that order, each a list of its own, and each is there only when the game has something in it'] = async () => {
  const seen = async (prefix) => {
    await fresh();
    await chrome.evaluate(prefix + BUILD_KEYS);
    return chrome.evaluate(`(async () => {
      ${ROWS}
      document.querySelector('#b-settings').click();
      await panelDrawn();
      await open('Controls');
      return rows().filter((r) => !r.cls.includes('back')).map((r) => r.label);
    })()`);
  };
  const all = await seen(WITH_MOUSE + 'window.__gamepad = true;');
  const keysOnly = await seen('');
  if (JSON.stringify(all) !== JSON.stringify(['Mouse controls', 'Keyboard controls', 'Gamepad controls']) || JSON.stringify(keysOnly) !== JSON.stringify(['Keyboard controls'])) throw new Error(`with a mouse and a gamepad ${JSON.stringify(all)}, with keys only ${JSON.stringify(keysOnly)}`);
};
checks['a game can have a row that opens a list of choices of its own (ui.choiceRow): the list marks the one that is chosen, a choice is made at once and the list stays, and the row shows it when the list is left'] = async () => {
  await fresh();
  await chrome.evaluate(WITH_MOUSE + 'window.__gamepad = true;' + BUILD_KEYS);
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    const listed = () => [...document.querySelectorAll('#bar-panel .prow:not(.back)')].map((e) => e.querySelector('.rl').textContent.trim() + (e.getAttribute('aria-checked') === 'true' ? ' *' : '') + (e.querySelector('.rv')?.textContent.trim() ? ' = ' + e.querySelector('.rv').textContent.trim() : ''));
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Controls');
    await open('Gamepad controls');
    const before = listed();
    await open('Axis 1');
    const choices = listed();
    await open('Forward');
    const after = listed();
    await back();
    return { before, choices, after, back: listed(), axis: window.__axis };
  })()`);
  const ok = JSON.stringify(got.before) === JSON.stringify(['Axis 1 = Side']) && JSON.stringify(got.choices) === JSON.stringify(['Side *', 'Forward'])
    && JSON.stringify(got.after) === JSON.stringify(['Side', 'Forward *']) && got.axis === 'f' && JSON.stringify(got.back) === JSON.stringify(['Axis 1 = Forward']);
  if (!ok) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['the rows that the game adds to Keyboard controls (bar.menu.keyboard.rows) come first, and Redefine keyboard keys is last, after a separator; alone it has none'] = async () => {
  const seen = async (prefix) => {
    await fresh();
    await chrome.evaluate(prefix + BUILD_KEYS);
    return chrome.evaluate(`(async () => {
      ${ROWS}
      document.querySelector('#b-settings').click();
      await panelDrawn();
      await open('Controls');
      await open('Keyboard controls');
      return [...document.querySelectorAll('#bar-panel .prow:not(.back), #bar-panel .sep')].map((e) => e.classList.contains('sep') ? '---' : e.querySelector('.rl').textContent.trim());
    })()`);
  };
  const withRows = await seen('window.__keyboardRows = true;');
  const alone = await seen('');
  if (JSON.stringify(withRows) !== JSON.stringify(['Builtin on-screen keyboard', '---', 'Redefine keyboard keys']) || JSON.stringify(alone) !== JSON.stringify(['Redefine keyboard keys'])) throw new Error(`with a row above it ${JSON.stringify(withRows)}, alone ${JSON.stringify(alone)}`);
};
checks['the rows that the game adds to Touch controls (bar.menu.touch.rows) follow Show controls'] = async () => {
  await fresh();
  await chrome.evaluate(`(async () => {
    localStorage.clear();
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    const model = '<label class="pick"><span>Show controls</span><select id="touchmode" aria-label="Show controls"><option value="auto">Automatic</option></select></label>';
    const shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game', model }, sdl: false, bar: { menu: { touch: { rows: (d) => { d.push({ kind: 'toggle', label: 'Grid', value: 'On', help: 'h', act() {} }); return d; } } } } });
    shell.show();
    shell.start();
  })()`);
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Controls');
    await open('Touch controls');
    return [...document.querySelectorAll('#bar-panel .prow:not(.back)')].map((e) => e.querySelector('.rl').textContent.trim());
  })()`);
  if (JSON.stringify(got) !== JSON.stringify(['Show controls', 'Grid'])) throw new Error(`got ${JSON.stringify(got)}`);
};
// the failures of Export data and Import data (found by the review): they are told to the player, whatever the game rejects with
const EXPORT_GAME = (files) => `{ data: { available: () => true, accept: ".zip", importable: () => false, read: async () => ({ lines: [], parts: {} }), apply: async () => {}, files: async () => { ${files} } }, menu: { game: { value: () => "", help: "h", rows: (d, ui) => ui.dataRows(d) } } }`;
const EXPORT_CLICK = `(async () => {
  ${ROWS}
  document.querySelector('#b-settings').click();
  await panelDrawn();
  await open('Game');
  await open('Export data');
  await wait(600);
  return { toast: document.getElementById('toast').textContent, downloads: window.__downloads };
})()`;
checks['Export data tells the player when the game cannot give its files, and still downloads what it could with a note of what it could not'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_GAME_SHELL(EXPORT_GAME('throw new Error("the browser would not open its storage")')));
  const failed = await chrome.evaluate(EXPORT_CLICK);
  await fresh();
  await chrome.evaluate(MAKE_GAME_SHELL(EXPORT_GAME('const files = [{ name: "a/b.txt", bytes: new Uint8Array([1]) }]; files.notes = ["Retail: its saved games could not be read, so they are not in this file."]; return files;')));
  const partial = await chrome.evaluate(EXPORT_CLICK);
  await fresh();
  await chrome.evaluate(MAKE_GAME_SHELL(EXPORT_GAME('const files = []; files.notes = ["The browser would not say what it keeps."]; return files;')));
  const nothing = await chrome.evaluate(EXPORT_CLICK);
  if (!/would not open its storage/.test(failed.toast) || failed.downloads !== 0 || !/Retail: its saved games could not be read/.test(partial.toast) || partial.downloads !== 1
    || !/would not say what it keeps/.test(nothing.toast) || /nothing to export/i.test(nothing.toast) || nothing.downloads !== 0) {
    throw new Error(`failed ${JSON.stringify(failed)}, partial ${JSON.stringify(partial)}, nothing ${JSON.stringify(nothing)}`);
  }
};
checks['an import that the game fails, whatever it rejects with, is told to the player with an alert and does not restart the page'] = async () => {
  const run = (rejection) => chrome.evaluate(`(async () => {
    localStorage.clear();
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    window.__alerts = [];
    window.alert = (message) => { window.__alerts.push(message); };
    window.confirm = () => true;
    window.__here = true;
    createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, bar: {
      data: { available: () => true, accept: '.zip', files: async () => [], importable: (name) => /\\.sav$/.test(name), read: async () => ({ lines: ['• a saved game'], later: [], unusable: [], parts: {} }), apply: () => Promise.reject(${rejection}) },
    } });
    const { makeZip } = await import('/web/zip.js');
    const zip = makeZip([{ name: 'q.sav', bytes: new Uint8Array([74, 83, 65, 86]) }]);
    const input = document.getElementById('pick-import');
    const transfer = new DataTransfer();
    transfer.items.add(new File([zip], 'export.zip'));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 700));
    return { alerts: window.__alerts, still: window.__here === true };
  })()`);
  await fresh();
  const withNull = await run('null');
  await fresh();
  const withError = await run('new Error("the browser is full")');
  if (withNull.alerts.length !== 1 || !/would not keep the data/.test(withNull.alerts[0]) || !withNull.still || withError.alerts.length !== 1 || !/the browser is full/.test(withError.alerts[0]) || !withError.still) {
    throw new Error(`null ${JSON.stringify(withNull)}, error ${JSON.stringify(withError)}`);
  }
};
// a canvas shell for the video controls (canvas-video.js): with a `picture` that records what the game is asked for (window.__asked), or without
const MAKE_VIDEO_SHELL = (picture, prefs = {}, density = '', min = '') => `(async () => {
  localStorage.clear();
  for (const [key, value] of Object.entries(${JSON.stringify(prefs)})) localStorage.setItem(key, value);
  const { createCanvasShell } = await import('/web/canvas-shell.js');
  window.__asked = [];
  window.__shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false${picture ? `, picture: { size: (width, height) => window.__asked.push([width, height])${density ? `, density: () => ${density}` : ''}${min ? `, min: ${min}` : ''} }` : ''} });
  window.__shell.show();
  window.__shell.start();
})()`;
const VIDEO_ROWS = `(async () => {
  ${ROWS}
  document.querySelector('#b-settings').click();
  await panelDrawn();
  await open('Video');
  return rows().filter((r) => !r.cls.includes('back') && !r.cls.includes('sep')).map((r) => r.label);
})()`;

checks['the Video section of a canvas shell has Scale, Scaler, Effects, Brightness and Performance mode, and no Scale or Scaler without a picture option'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  const withPicture = await chrome.evaluate(VIDEO_ROWS);
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(false));
  const without = await chrome.evaluate(VIDEO_ROWS);
  if (JSON.stringify(withPicture) !== JSON.stringify(['Scale', 'Scaler', 'Effects', 'Brightness', 'Performance mode']) || JSON.stringify(without) !== JSON.stringify(['Effects', 'Brightness', 'Performance mode'])) {
    throw new Error(`with: ${JSON.stringify(withPicture)}, without: ${JSON.stringify(without)}`);
  }
};
checks['the Effects row of a canvas game opens Off and the four groups of effects, a group opens its effects, and nothing talks of a scaler'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  const got = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Video');
    const row = [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === 'Effects');
    const value = row.querySelector('.rv').textContent.trim();
    row.click();
    await panelDrawn();
    const labels = () => [...document.querySelectorAll('#bar-panel .prow')].filter((e) => !e.classList.contains('back')).map((e) => e.querySelector('.rl').textContent.trim());
    const choices = labels();
    let text = document.querySelector('#bar-panel').textContent;
    await open('CRT');
    const crt = labels();
    text += document.querySelector('#bar-panel').textContent;
    await back();
    await open('Image');
    const image = labels();
    return { value, choices, crt, image, text };
  })()`);
  const want = { value: 'Off', choices: ['Off', 'CRT', 'LCD and handhelds', 'Colour', 'Image'], crt: ['CRT', 'Flat CRT', 'zfast CRT', 'Dot mask', 'Phosphor', 'TV', 'TV (interlaced)'], image: ['Neon', 'Emboss', 'Kuwahara', 'FXAA', 'FSR 1'] };
  if (JSON.stringify({ value: got.value, choices: got.choices, crt: got.crt, image: got.image }) !== JSON.stringify(want) || /scaler|renderer|GPU/i.test(got.text)) throw new Error(`got ${JSON.stringify({ ...got, text: got.text.slice(0, 80) })}`);
};
// ---- the video controls act on the game (canvas-video.js, bindCanvasVideo) ----
// what the shell should ask for with the frame's box as it is now: [width, height], the box in CSS pixels over the divisor (the engine multiplies by the device pixel ratio itself: its own Full is the box times the ratio)
const EXPECT_ASK = (divisor) => `(() => { const f = document.getElementById('frame'); return [Math.max(1, Math.round(f.clientWidth / ${divisor})), Math.max(1, Math.round(f.clientHeight / ${divisor}))]; })()`;
// chooses a list entry of the Video section through the panel: the row, then the choice (a group of effects: the row, the group, the choice)
const CHOOSE = (...path) => `(async () => {
  ${ROWS}
  document.querySelector('#b-settings').click();
  await panelDrawn();
  await open('Video');
  for (const label of ${JSON.stringify(path)}) await open(label);
})()`;
// the same from where a choice leaves the panel: open, at the list the choice was made in
const CHOOSE_AGAIN = (...path) => `(async () => {
  ${ROWS}
  for (const label of ${JSON.stringify(path)}) await open(label);
})()`;
const ask = (a, b) => JSON.stringify(a) === JSON.stringify(b);

checks['the game is asked for a size once it is up, when the choice changes, and after the frame has changed and been quiet'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  await chrome.evaluate(`window.__shell.picture.apply()`);
  const none = await chrome.evaluate(`window.__asked.length`);                      // Full, and never asked: nothing for the game
  await chrome.evaluate(CHOOSE('Scale', '0.33x'));
  await sleep(300);
  const third = await chrome.evaluate(`({ asked: window.__asked.slice(), want: ${EXPECT_ASK(3)}, saved: localStorage.getItem('t.picturesize'), select: document.getElementById('picturesize').value })`);
  // ten changes of the frame's width in a row, 15 ms apart, are one ask after the quiet
  await chrome.evaluate(`(async () => { const f = document.getElementById('frame'); for (let i = 0; i < 10; i++) { f.style.width = (700 + i * 5) + 'px'; await new Promise((r) => setTimeout(r, 15)); } })()`);
  await sleep(500);
  const resized = await chrome.evaluate(`({ asked: window.__asked.slice(), want: ${EXPECT_ASK(3)} })`);
  await chrome.evaluate(CHOOSE_AGAIN('1x'));
  await sleep(300);
  const full = await chrome.evaluate(`({ asked: window.__asked.slice(), want: ${EXPECT_ASK(1)} })`);
  if (none !== 0 || third.asked.length !== 1 || !ask(third.asked[0], third.want) || third.saved !== '3' || third.select !== '3'
    || resized.asked.length !== 2 || !ask(resized.asked[1], resized.want) || full.asked.length !== 3 || !ask(full.asked[2], full.want)) {
    throw new Error(`none ${none}, third ${JSON.stringify(third)}, resized ${JSON.stringify(resized)}, full ${JSON.stringify(full)}`);
  }
};
const PICK_SIZE = (value) => `(() => { const s = document.getElementById('picturesize'); s.value = '${value}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`;
// the value of the Video row of the settings list
const VIDEO_VALUE = `(async () => {
  ${ROWS}
  document.querySelector('#b-settings').click();
  await panelDrawn();
  return rows().find((r) => r.label === 'Video').value;
})()`;
checks['the Video row of a canvas game shows its Scale, as the row of a game with a scaler shows the scaler, and its effect when there is one'] = async () => {
  const value = async (picture, prefs) => { await fresh(); await chrome.evaluate(MAKE_VIDEO_SHELL(picture, prefs)); return chrome.evaluate(VIDEO_VALUE); };
  const got = [await value(true, {}), await value(true, { 't.effect': 'crt' }), await value(true, { 't.picturesize': '2' }), await value(true, { 't.effect': 'crt', 't.picturesize': '4' }), await value(false, { 't.effect': 'crt' }), await value(false, {})];
  // (a Scale in the row says its resolution too, "1x (1280x720)": what is checked here is the words, and the sizes have a check of their own below)
  const plain = got.map((v) => v.replace(/ \(\d+×\d+\)/, ''));
  if (JSON.stringify(plain) !== JSON.stringify(['1x', 'CRT, 1x', '0.5x', 'CRT, 0.25x', 'CRT', ''])) throw new Error(`got ${JSON.stringify(got)}`);
};
// what the Scale labels should say with the frame's box as it is now: the box in CSS pixels over the divisor, rounded, times the density the game says, with the half pixel cut off as the engine does
const EXPECT_LABELS = (density = 1) => `(() => { const f = document.getElementById('frame'); return ['1x', '0.5x', '0.33x', '0.25x'].map((name, i) => name + ' (' + Math.floor(Math.max(1, Math.round(f.clientWidth / (i + 1))) * ${density} + 1e-9) + '\\u00d7' + Math.floor(Math.max(1, Math.round(f.clientHeight / (i + 1))) * ${density} + 1e-9) + ')'); })()`;
const SCALE_LABELS = `[...document.getElementById('picturesize').options].map((o) => o.textContent)`;
checks['the Scale labels say the resolution each size gives for the window, change with the window, count the pixels the game draws for each it is asked for, and are plain while there is no box'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  await chrome.evaluate(`window.__shell.picture.apply()`);
  await sleep(300);
  const first = await chrome.evaluate(`({ got: ${SCALE_LABELS}, want: ${EXPECT_LABELS(1)}, shown: (() => { const s = document.getElementById('picturesize'); return s.options[s.selectedIndex].textContent; })() })`);
  await chrome.evaluate(`document.getElementById('frame').style.width = '700px'`);
  await sleep(500);
  const resized = await chrome.evaluate(`({ got: ${SCALE_LABELS}, want: ${EXPECT_LABELS(1)} })`);
  await chrome.evaluate(`document.getElementById('frame').style.display = 'none'`);
  await sleep(500);
  const hidden = await chrome.evaluate(SCALE_LABELS);
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true, {}, '1.5'));
  await chrome.evaluate(`window.__shell.picture.apply()`);
  await sleep(300);
  const dense = await chrome.evaluate(`({ got: ${SCALE_LABELS}, want: ${EXPECT_LABELS(1.5)} })`);
  if (!ask(first.got, first.want) || !/^1x \(\d+×\d+\)$/.test(first.shown) || !ask(resized.got, resized.want) || ask(resized.got, first.got)
    || !ask(hidden, ['1x', '0.5x', '0.33x', '0.25x']) || !ask(dense.got, dense.want) || ask(dense.got, first.got)) {
    throw new Error(`first ${JSON.stringify(first)}, resized ${JSON.stringify(resized)}, hidden ${JSON.stringify(hidden)}, dense ${JSON.stringify(dense)}`);
  }
};
checks['the Scale list of a game with a scaler (Raptor) says the resolution each size gives, in the same way as the Scale list of a canvas game: "3x (960x600)", of its 320x200 picture'] = async () => {
  await fresh();
  await chrome.evaluate(BUILD_DOS);
  const got = await chrome.evaluate(`[...document.getElementById('scale').options].map((o) => [o.value, o.textContent])`);
  const want = [2, 3, 4, 6, 8].map((n) => [String(n), `${n}x (${320 * n}×${200 * n})`]);
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
checks['a game that cannot draw below a size (min) is asked for at least it, at the shape of the window, and the Scale labels say that size and not the smaller one that was not asked'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true, { 't.picturesize': '4' }, '1.5', '{ width: 320, height: 200 }'));
  await chrome.evaluate(`(() => { const f = document.getElementById('frame'); f.style.width = '640px'; f.style.height = '320px'; })()`);
  await chrome.evaluate(`window.__shell.picture.apply()`);
  await sleep(600);
  const got = await chrome.evaluate(`({ asked: window.__asked.at(-1), labels: ${SCALE_LABELS}, box: (() => { const f = document.getElementById('frame'); return [f.clientWidth, f.clientHeight]; })() })`);
  // the quarter of the box, made larger both ways until it is as large as the smallest size, which keeps its shape
  const [w, h] = got.box.map((n) => n / 4), k = Math.max(1, 320 / w, 200 / h);
  const want = [Math.round(w * k), Math.round(h * k)];
  const shapeKept = Math.abs(got.asked[0] / got.asked[1] - got.box[0] / got.box[1]) < 0.02;
  const label = `0.25x (${Math.floor(want[0] * 1.5)}\u00d7${Math.floor(want[1] * 1.5)})`;
  if (!ask(got.asked, want) || got.asked[0] < 320 || got.asked[1] < 200 || !shapeKept || got.labels[3] !== label || got.labels[0] === '1x') {
    throw new Error(`asked ${JSON.stringify(got.asked)}, want ${JSON.stringify(want)}, labels ${JSON.stringify(got.labels)}, want ${label}`);
  }
};
checks['the Scale list of the panel shows the resolutions, and choosing one of them by its label with the resolution acts and is kept'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  await chrome.evaluate(`window.__shell.picture.apply()`);
  await sleep(300);
  const listed = await chrome.evaluate(`(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    await open('Video');
    const video = rows().find((r) => r.label === 'Scale').value;
    await open('Scale');
    return { video, list: rows().filter((r) => !r.cls.includes('back') && !r.cls.includes('sep')).map((r) => r.label) };
  })()`);
  const want = await chrome.evaluate(EXPECT_LABELS(1));
  await chrome.evaluate(CHOOSE_AGAIN('0.25x'));
  await sleep(300);
  const chose = await chrome.evaluate(`({ asked: window.__asked.slice(), want: ${EXPECT_ASK(4)}, saved: localStorage.getItem('t.picturesize') })`);
  if (!ask(listed.list, want) || listed.video !== want[0] || chose.asked.length !== 1 || !ask(chose.asked[0], chose.want) || chose.saved !== '4') throw new Error(`listed ${JSON.stringify(listed)}, want ${JSON.stringify(want)}, chose ${JSON.stringify(chose)}`);
};
checks['with an effect showing the brightness is on the display and not on the game canvas, and with none it is on the game canvas'] = async () => {
  const filters = `({ game: getComputedStyle(document.getElementById('g')).filter, display: document.querySelector('canvas.display') ? getComputedStyle(document.querySelector('canvas.display')).filter : null })`;
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true, { 't.brightness': '150', 't.effect': 'grayscale' }));
  await chrome.waitFor(`document.getElementById('frame').classList.contains('effect')`, 15000, 'the effect class');
  const on = await chrome.evaluate(filters);
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true, { 't.brightness': '150' }));
  const off = await chrome.evaluate(filters);
  if (on.game !== 'none' || on.display !== 'brightness(1.5)' || off.game !== 'brightness(1.5)') throw new Error(`with an effect ${JSON.stringify(on)}, with none ${JSON.stringify(off)}`);
};
checks['no size is asked while the frame has no box, and the box is asked for when it comes back'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  await chrome.evaluate(`window.__shell.picture.apply()`);
  await chrome.evaluate(`document.getElementById('frame').style.display = 'none'`);
  await sleep(300);
  await chrome.evaluate(PICK_SIZE(3));
  await sleep(300);
  const hidden = await chrome.evaluate(`window.__asked.slice()`);
  await chrome.evaluate(`document.getElementById('frame').style.display = ''`);
  await chrome.waitFor(`window.__asked.length >= 1`, 5000, 'a size asked for once the frame has its box');
  await sleep(300);
  const back = await chrome.evaluate(`({ asked: window.__asked.slice(), want: ${EXPECT_ASK(3)} })`);
  if (hidden.length || back.asked.length !== 1 || !ask(back.asked[0], back.want)) throw new Error(`with no box ${JSON.stringify(hidden)}, with it ${JSON.stringify(back)}`);
};
checks['a change of fullscreen asks for the size again, once, after the quiet'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  await chrome.evaluate(`window.__shell.picture.apply()`);
  await sleep(300);                                                          // (the observer's first report of the frame is over)
  await chrome.evaluate(PICK_SIZE(3));
  await sleep(300);
  const first = await chrome.evaluate(`window.__asked.length`);
  await chrome.evaluate(`(() => { document.dispatchEvent(new Event('fullscreenchange')); document.dispatchEvent(new Event('fullscreenchange')); })()`);
  await sleep(500);
  const after = await chrome.evaluate(`({ asked: window.__asked.slice(), want: ${EXPECT_ASK(3)} })`);
  if (first !== 1 || after.asked.length !== 2 || !ask(after.asked[1], after.want)) throw new Error(`first ${first}, after ${JSON.stringify(after)}`);
};
checks['a game with no Scale says nothing of it in the words of its Video row and its effects'] = async () => {
  const words = `(async () => {
    ${ROWS}
    document.querySelector('#b-settings').click();
    await panelDrawn();
    const video = [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === 'Video').dataset.help;
    await open('Video');
    await open('Effects');
    await open('CRT');
    const crt = [...document.querySelectorAll('#bar-panel .prow:not(.back)')].find((e) => e.querySelector('.rl').textContent.trim() === 'CRT').dataset.help;
    const effects = document.querySelector('label[title*="Screen effects"]').title;
    return { video, crt, effects };
  })()`;
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(false));
  const without = await chrome.evaluate(words);
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  const withSize = await chrome.evaluate(words);
  const talks = (text) => /\bScale\b|smaller picture|how large/i.test(text);
  if (talks(without.video) || talks(without.crt) || talks(without.effects) || !/how large/i.test(withSize.video) || !/smaller Scale shows it/.test(withSize.crt) || !/\bScale\b/.test(withSize.effects)) {
    throw new Error(`without ${JSON.stringify(without)}, with ${JSON.stringify(withSize)}`);
  }
};
checks['a picture smaller than the window is stretched with sharp pixels, and Full is left to the browser as it was'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  const rendering = `getComputedStyle(document.getElementById('g')).imageRendering`;
  const pick = (value) => `(() => { const s = document.getElementById('picturesize'); s.value = '${value}'; s.dispatchEvent(new Event('change', { bubbles: true })); return ${rendering}; })()`;
  const full = await chrome.evaluate(rendering);
  const third = await chrome.evaluate(pick(3));
  const quarter = await chrome.evaluate(pick(4));
  const back = await chrome.evaluate(pick(1));
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true, { 't.picturesize': '2' }));
  const saved = await chrome.evaluate(rendering);
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(false));
  const noPicture = await chrome.evaluate(rendering);
  if (full !== 'auto' || third !== 'pixelated' || quarter !== 'pixelated' || back !== 'auto' || saved !== 'pixelated' || noPicture !== 'auto') {
    throw new Error(`Full ${full}, Third ${third}, Quarter ${quarter}, Full again ${back}, saved Half ${saved}, no picture option ${noPicture}`);
  }
};
checks['a saved Scale is asked for when the game is up, and not before'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true, { 't.picturesize': '4' }));
  await sleep(300);
  const before = await chrome.evaluate(`window.__asked.length`);
  await chrome.evaluate(`window.__shell.picture.apply()`);
  const after = await chrome.evaluate(`({ asked: window.__asked.slice(), want: ${EXPECT_ASK(4)}, select: document.getElementById('picturesize').value })`);
  if (before !== 0 || after.asked.length !== 1 || !ask(after.asked[0], after.want) || after.select !== '4') throw new Error(`before ${before}, after ${JSON.stringify(after)}`);
};
checks['at a device pixel ratio of 1.5 the game is asked in CSS pixels: the engine multiplies by the ratio itself, so Full and a third of it stay what they are'] = async () => {
  await fresh();
  try {
    await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1.5, mobile: false });
    await sleep(200);
    await chrome.evaluate(MAKE_VIDEO_SHELL(true, { 't.picturesize': '3' }));
    await chrome.evaluate(`window.__shell.picture.apply()`);
    const got = await chrome.evaluate(`({ asked: window.__asked.slice(), want: ${EXPECT_ASK(3)}, dpr: devicePixelRatio, box: [document.getElementById('frame').clientWidth, document.getElementById('frame').clientHeight] })`);
    if (got.dpr !== 1.5 || got.asked.length !== 1 || !ask(got.asked[0], got.want) || got.want[0] !== Math.round(got.box[0] / 3)) throw new Error(`got ${JSON.stringify(got)}`);
  } finally {
    await chrome.send('Emulation.clearDeviceMetricsOverride');
  }
};
checks['saved choices that are not valid are the defaults, and nothing throws'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true, { 't.picturesize': '7', 't.effect': 'bogus', 't.brightness': 'abc' }));
  await chrome.evaluate(`window.__shell.picture.apply()`);
  await sleep(300);
  const got = await chrome.evaluate(`({ size: document.getElementById('picturesize').value, effect: document.getElementById('effect').value, brightness: document.getElementById('brightness').value,
    asked: window.__asked.length, cls: document.getElementById('frame').classList.contains('effect') || document.getElementById('frame').classList.contains('bright') })`);
  if (got.size !== '1' || got.effect !== 'off' || got.brightness !== '100' || got.asked !== 0 || got.cls) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['choosing an effect in the panel shows it over the game, Off takes it away, and a saved effect shows from the start'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  await chrome.evaluate(CHOOSE('Effects', 'Image', 'Neon'));
  await chrome.waitFor(`document.getElementById('frame').classList.contains('effect')`, 10000, 'the effect class');
  const on = await chrome.evaluate(`({ saved: localStorage.getItem('t.effect'), canvas: !!document.querySelector('#frame canvas.display'), select: document.getElementById('effect').value })`);
  await chrome.evaluate(`(async () => { document.getElementById('effect').value = 'off'; document.getElementById('effect').dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(200);
  const off = await chrome.evaluate(`({ saved: localStorage.getItem('t.effect'), cls: document.getElementById('frame').classList.contains('effect') })`);
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true, { 't.effect': 'grayscale' }));
  await chrome.waitFor(`document.getElementById('frame').classList.contains('effect')`, 10000, 'the saved effect');
  if (on.saved !== 'neon' || !on.canvas || on.select !== 'neon' || off.saved !== 'off' || off.cls) throw new Error(`on ${JSON.stringify(on)}, off ${JSON.stringify(off)}`);
};
checks['an effect that cannot be loaded goes back to Off with a toast, and the choice is kept as Off'] = async () => {
  await fresh();
  const got = await chrome.evaluate(`(async () => {
    localStorage.clear();
    const { buildStage } = await import('/web/dom.js');
    const { createCore } = await import('/web/core.js');
    const { canvasVideoModel, bindCanvasVideo } = await import('/web/canvas-video.js');
    buildStage(document.querySelector('main'), { canvas: document.getElementById('g'), label: 'G', model: canvasVideoModel({ picture: false }), about: '' });
    const core = createCore({ id: 't', canvas: document.getElementById('g') });
    bindCanvasVideo(core, { load: () => Promise.reject(new Error('no network')) });
    const select = document.getElementById('effect');
    select.value = 'crt';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    return { value: select.value, saved: localStorage.getItem('t.effect'), toast: document.getElementById('toast').textContent, cls: document.getElementById('frame').classList.contains('effect') };
  })()`);
  if (got.value !== 'off' || got.saved !== 'off' || !got.toast.includes('Screen effect') || !got.toast.includes('no network') || got.cls) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['brightness sets the filter variable and the class, and 100 takes them away'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(false));
  const got = await chrome.evaluate(`(async () => {
    const b = document.getElementById('brightness'), f = document.getElementById('frame');
    const set = (v) => { b.value = String(v); b.dispatchEvent(new Event('input', { bubbles: true })); };
    const start = { cls: f.classList.contains('bright'), value: b.value };
    set(130);
    const bright = { cls: f.classList.contains('bright'), variable: f.style.getPropertyValue('--bright'), saved: localStorage.getItem('t.brightness'), filter: getComputedStyle(document.getElementById('g')).filter };
    set(100);
    return { start, bright, normal: { cls: f.classList.contains('bright'), filter: getComputedStyle(document.getElementById('g')).filter } };
  })()`);
  if (got.start.cls || got.start.value !== '100' || !got.bright.cls || got.bright.variable !== '1.3' || got.bright.saved !== '130' || got.bright.filter !== 'brightness(1.3)' || got.normal.cls || got.normal.filter !== 'none') {
    throw new Error(`got ${JSON.stringify(got)}`);
  }
};
checks['a canvas shell with a picture that is not a function is refused'] = async () => {
  await fresh();
  const message = await chrome.evaluate(`(async () => {
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    try { createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, picture: {} }); return 'no error'; } catch (e) { return e.message; }
  })()`);
  if (message !== 'options.picture.size must be a function') throw new Error(message);
};

// ---- Performance mode (canvas-video.js): a row of Video that turns off the copies of the game's picture (the screen effect, the Scaler, the Widescreen filler); tools/low-power-test.mjs has the logic with fakes
// the rows of the open Video list, with whether each is greyed, and the state of the page that the mode changes
const PERFORMANCE_STATE = `(() => {
  const frame = document.getElementById('frame');
  return {
    effectShown: frame.classList.contains('effect'), wide: frame.classList.contains('wide'), fillers: frame.querySelectorAll('video.filler').length,
    pressed: document.getElementById('b-performance')?.getAttribute('aria-pressed') ?? null, effectDisabled: document.getElementById('effect')?.disabled ?? null,
    wideDisabled: document.getElementById('b-wide')?.disabled ?? null, effectValue: document.getElementById('effect')?.value ?? null, saved: localStorage.getItem('t.performance'),
  };
})()`;
const VIDEO_ROW_STATES = `(async () => {
  document.querySelector('#b-settings').click();
  await new Promise((r) => setTimeout(r, 500));
  const open = (label) => [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl').textContent.trim() === label);
  open('Video').click();
  await new Promise((r) => setTimeout(r, 400));
  return [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].map((e) => ({ label: (e.querySelector('.rl') || e).textContent.replace(/\\s+/g, ' ').trim(), disabled: e.getAttribute('aria-disabled') === 'true', checked: e.getAttribute('aria-checked'), value: e.querySelector('.rv')?.textContent.trim() || '' }));
})()`;
const CLICK_ROW = (label) => `(async () => {
  [...document.querySelectorAll('#bar-panel .prow')].find((e) => e.querySelector('.rl')?.textContent.trim() === ${JSON.stringify(label)}).click();
  await new Promise((r) => setTimeout(r, 500));
})()`;
checks['Performance mode is a switch at the end of Video, off at the start; on, the effect and the Widescreen filler go and their rows are greyed; off, they come back'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL({ 't.effect': 'crt', 't.wide': '1', 't.aspect': '16:10' }));
  await sleep(700);
  const start = await chrome.evaluate(PERFORMANCE_STATE);
  const rows = await chrome.evaluate(VIDEO_ROW_STATES);
  const labels = rows.map((r) => r.label);
  if (labels.at(-1) !== 'Performance mode' || rows.at(-1).checked !== 'false' || rows.at(-1).disabled) throw new Error(`the last row is not an Off Performance mode: ${JSON.stringify(rows.slice(-3))}`);
  if (!start.effectShown || !start.wide || start.fillers !== 1 || start.pressed !== 'false') throw new Error(`at the start: ${JSON.stringify(start)}`);
  await chrome.evaluate(CLICK_ROW('Performance mode'));
  const on = await chrome.evaluate(PERFORMANCE_STATE);
  const onRows = await chrome.evaluate(`[...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].map((e) => ({ label: (e.querySelector('.rl') || e).textContent.replace(/\\s+/g, ' ').trim(), disabled: e.getAttribute('aria-disabled') === 'true', checked: e.getAttribute('aria-checked') }))`);
  const effectRow = onRows.find((r) => r.label === 'Effects'), mode = onRows.at(-1);
  if (on.effectShown || on.wide || on.fillers !== 0 || on.pressed !== 'true' || !on.effectDisabled || !on.wideDisabled || on.effectValue !== 'crt' || on.saved !== '1') throw new Error(`on: ${JSON.stringify(on)}`);
  if (!effectRow?.disabled || mode.label !== 'Performance mode' || mode.checked !== 'true' || mode.disabled) throw new Error(`rows while on: ${JSON.stringify(onRows.slice(-6))}`);
  const reason = await chrome.evaluate(`document.getElementById('effect').closest('label').title`);
  if (!reason.startsWith('Off while Performance mode is on')) throw new Error(`the Effects help does not say why: ${reason.slice(0, 120)}`);
  await chrome.evaluate(CLICK_ROW('Performance mode'));
  await sleep(500);
  const off = await chrome.evaluate(PERFORMANCE_STATE);
  const title = await chrome.evaluate(`document.getElementById('effect').closest('label').title`);
  if (!off.effectShown || !off.wide || off.fillers !== 1 || off.pressed !== 'false' || off.effectDisabled || off.wideDisabled || off.effectValue !== 'crt' || title.startsWith('Off while')) throw new Error(`off again: ${JSON.stringify(off)} ${title.slice(0, 80)}`);
};
checks['Performance mode is kept: a page with it saved starts with the effect and the filler off, and the choices are still in the lists'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_ASPECT_SHELL({ 't.effect': 'crt', 't.wide': '1', 't.aspect': '16:10', 't.performance': '1' }));
  await sleep(700);
  const state = await chrome.evaluate(PERFORMANCE_STATE);
  if (state.effectShown || state.wide || state.fillers !== 0 || state.pressed !== 'true' || !state.effectDisabled || state.effectValue !== 'crt') throw new Error(JSON.stringify(state));
  const displays = await chrome.evaluate(`document.querySelectorAll('#frame canvas.display').length`);
  if (displays !== 0) throw new Error(`a display canvas was made while the mode is on: ${displays}`);
};
checks['a game with no screen effects has no Performance mode row'] = async () => {
  await fresh();
  await chrome.evaluate(`(async () => {
    localStorage.clear();
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    window.__shell = createCanvasShell({ id: 't', canvas: document.getElementById('g'), stage: { label: 'Game' }, sdl: false, effects: false });
    window.__shell.show();
    window.__shell.start();
  })()`);
  const rows = await chrome.evaluate(VIDEO_ROW_STATES);
  const has = await chrome.evaluate(`!!document.getElementById('b-performance')`);
  if (has || rows.some((r) => r.label === 'Performance mode') || !rows.some((r) => r.label === 'Brightness')) throw new Error(`${has}: ${JSON.stringify(rows.map((r) => r.label))}`);
};

// ---- the display canvas (display.js): a game that draws its own WebGL2 canvas as the engine does (no alpha, the picture not kept after it is shown): the left half red and the
// right half blue, every frame, from a frame loop that started before the shell's; and the stage around it, 800x450
const SYNTH = (width, height, rows = false) => `(async () => {
  localStorage.clear();
  window.__errors = [];
  addEventListener('error', (e) => window.__errors.push(e.message));
  const { buildStage } = await import('/web/dom.js');
  const g = document.getElementById('g');
  g.width = ${width}; g.height = ${height};
  const gl = g.getContext('webgl2', { alpha: false, preserveDrawingBuffer: false });
  const draw = () => {
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, half = Math.floor(w / 2);
    gl.enable(gl.SCISSOR_TEST);
    if (${rows}) {                                                        // the upper half white, the lower half black
      const lower = Math.floor(h / 2);
      gl.scissor(0, 0, w, lower); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.scissor(0, lower, w, h - lower); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    } else {
      gl.scissor(0, 0, half, h); gl.clearColor(1, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.scissor(half, 0, w - half, h); gl.clearColor(0, 0, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  buildStage(document.querySelector('main'), { canvas: g, label: 'G', model: '', about: '' });
  document.getElementById('stage').hidden = false;
  const frame = document.getElementById('frame');
  frame.style.cssText = 'width: 800px; height: 450px; min-width: 0';
  window.__problems = [];
  const { createDisplay } = await import('/web/display.js');
  window.__display = createDisplay({ frame, source: g, keepBuffer: true, onProblem: (m) => window.__problems.push(m) });
})()`;
// the display's size and two pixels of it (a quarter and three quarters across, the middle row), or null when there is no display canvas
const DISPLAY_PIXELS = `(() => {
  const d = document.querySelector('#frame canvas.display');
  if (!d) return null;
  const gl = d.getContext('webgl2');
  const px = (x, y) => { const a = new Uint8Array(4); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a); return [...a]; };
  return { size: [d.width, d.height], left: px(Math.floor(d.width / 4), Math.floor(d.height / 2)), right: px(Math.floor(d.width * 3 / 4), Math.floor(d.height / 2)) };
})()`;
const isGrey = (p) => Math.abs(p[0] - p[1]) <= 2 && Math.abs(p[1] - p[2]) <= 2 && p[0] > 10;

checks['a screen effect draws the game\'s canvas, whole, from the game\'s own frame'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await sleep(500);
  const got = await chrome.evaluate(`({ px: ${DISPLAY_PIXELS}, copies: window.__display.copies, cls: document.getElementById('frame').classList.contains('effect'), errors: window.__errors, problems: window.__problems })`);
  // (grey of red and of blue, each not black: the copy was made while the game's picture was still there; and they differ: both halves came across)
  if (!got.px || !isGrey(got.px.left) || !isGrey(got.px.right) || Math.abs(got.px.left[0] - got.px.right[0]) < 5 || got.copies < 3 || !got.cls || got.errors.length || got.problems.length) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['the display shows the game\'s picture the right way up'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480, true));
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await chrome.waitFor(`window.__display.copies >= 3`, 15000, 'three copies');
  const got = await chrome.evaluate(`(() => {
    const d = document.querySelector('#frame canvas.display');
    const gl = d.getContext('webgl2');
    const px = (x, y) => { const a = new Uint8Array(4); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a); return a[0]; };      // (y from the bottom)
    return { top: px(Math.floor(d.width / 2), Math.floor(d.height * 3 / 4)), bottom: px(Math.floor(d.width / 2), Math.floor(d.height / 4)) };
  })()`);
  if (got.top < 200 || got.bottom > 30) throw new Error(`the upper part of the display has ${got.top} and the lower ${got.bottom}: the picture is upside down, or not drawn`);
};
checks['with no effect nothing is copied: no display canvas, no upload, and hide() stops the copies'] = async () => {
  await fresh();
  await chrome.evaluate(`(() => { window.__uploads = 0; for (const name of ['texImage2D', 'texSubImage2D']) { const was = WebGL2RenderingContext.prototype[name]; WebGL2RenderingContext.prototype[name] = function (...a) { window.__uploads++; return was.apply(this, a); }; } })()`);
  await chrome.evaluate(SYNTH(640, 480));
  await sleep(400);
  const before = await chrome.evaluate(`({ canvas: !!document.querySelector('#frame canvas.display'), copies: window.__display.copies, uploads: window.__uploads, cls: document.getElementById('frame').classList.contains('effect') })`);
  await chrome.evaluate(`window.__display.show('crt')`);
  await chrome.waitFor(`window.__display.copies >= 3`, 15000, 'three copies (software GL can be slow)');
  const on = await chrome.evaluate(`({ copies: window.__display.copies, uploads: window.__uploads })`);
  await chrome.evaluate(`window.__display.hide()`);
  const off = await chrome.evaluate(`({ copies: window.__display.copies, uploads: window.__uploads })`);
  await sleep(400);
  const after = await chrome.evaluate(`({ copies: window.__display.copies, uploads: window.__uploads, cls: document.getElementById('frame').classList.contains('effect'), hidden: document.querySelector('#frame canvas.display').hidden })`);
  if (before.canvas || before.copies || before.uploads || before.cls || on.copies < 3 || on.uploads < 3 || after.copies !== off.copies || after.uploads !== off.uploads || after.cls || !after.hidden) {
    throw new Error(`before ${JSON.stringify(before)}, on ${JSON.stringify(on)}, off ${JSON.stringify(off)}, after ${JSON.stringify(after)}`);
  }
};
checks['a game canvas of 0x0 is not drawn and is no error, and the display draws once it has a size and follows a new one'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(0, 0));
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await sleep(400);
  const empty = await chrome.evaluate(`({ copies: window.__display.copies, errors: window.__errors, problems: window.__problems })`);
  await chrome.evaluate(`(() => { const g = document.getElementById('g'); g.width = 64; g.height = 48; })()`);
  await sleep(400);
  const sized = await chrome.evaluate(`({ px: ${DISPLAY_PIXELS}, copies: window.__display.copies })`);
  await chrome.evaluate(`(() => { const g = document.getElementById('g'); g.width = 320; g.height = 240; })()`);
  await sleep(100);
  const c1 = await chrome.evaluate(`window.__display.copies`);
  await sleep(400);
  const changed = await chrome.evaluate(`({ px: ${DISPLAY_PIXELS}, copies: window.__display.copies, errors: window.__errors })`);
  if (empty.copies !== 0 || empty.errors.length || empty.problems.length || sized.copies < 3 || !isGrey(sized.px.left) || changed.copies <= c1 || !isGrey(changed.px.left) || !isGrey(changed.px.right) || changed.errors.length) {
    throw new Error(`empty ${JSON.stringify(empty)}, sized ${JSON.stringify(sized)}, changed ${JSON.stringify(changed)}`);
  }
};
const HAS_EFFECT = `document.getElementById('frame').classList.contains('effect')`;
checks['the effect class comes with the first copy: until then the game\'s canvas shows'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  const at = await chrome.evaluate(`(() => { window.__display.show('grayscale'); return ${HAS_EFFECT}; })()`);
  await chrome.waitFor(`window.__display.copies >= 1`, 15000, 'the first copy');
  const after = await chrome.evaluate(HAS_EFFECT);
  await fresh();
  await chrome.evaluate(SYNTH(0, 0));
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await sleep(400);
  const empty = await chrome.evaluate(HAS_EFFECT);
  if (at || !after || empty) throw new Error(`at show ${at}, after the first copy ${after}, with a 0x0 game canvas ${empty}`);
};
checks['a frame with no box is not drawn, and is drawn again when it has one'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await chrome.waitFor(`window.__display.copies >= 3`, 15000, 'three copies');
  await chrome.evaluate(`document.getElementById('frame').style.display = 'none'`);
  await sleep(150);                                                          // (a frame that was in flight)
  const a = await chrome.evaluate(`window.__display.copies`);
  await sleep(400);
  const b = await chrome.evaluate(`window.__display.copies`);
  await chrome.evaluate(`document.getElementById('frame').style.display = ''`);
  await chrome.waitFor(`window.__display.copies >= ${b + 3}`, 15000, 'copies after the box is back');
  if (a !== b) throw new Error(`${b - a} frames were drawn into a frame with no box`);
};
checks['pause() stops the copies and keeps the effect and the last picture, resume() goes on'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await chrome.waitFor(`window.__display.copies >= 3`, 15000, 'three copies');
  await chrome.evaluate(`window.__display.pause()`);
  await sleep(150);
  const a = await chrome.evaluate(`({ copies: window.__display.copies, px: ${DISPLAY_PIXELS} })`);
  await sleep(400);
  const b = await chrome.evaluate(`({ copies: window.__display.copies, px: ${DISPLAY_PIXELS}, cls: ${HAS_EFFECT}, hidden: document.querySelector('#frame canvas.display').hidden })`);
  await chrome.evaluate(`window.__display.resume()`);
  await chrome.waitFor(`window.__display.copies >= ${b.copies + 3}`, 15000, 'copies after resume()');
  if (a.copies !== b.copies || !b.cls || b.hidden || JSON.stringify(a.px) !== JSON.stringify(b.px) || !isGrey(b.px.left)) throw new Error(`paused ${JSON.stringify(a)}, later ${JSON.stringify(b)}`);
};
checks['stop() of the shell pauses the display and start() goes on'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true, { 't.effect': 'grayscale' }));
  await chrome.waitFor(`window.__shell.picture.display?.copies >= 3`, 15000, 'three copies');
  await chrome.evaluate(`window.__shell.stop()`);
  await sleep(150);
  const a = await chrome.evaluate(`window.__shell.picture.display.copies`);
  await sleep(400);
  const b = await chrome.evaluate(`({ copies: window.__shell.picture.display.copies, cls: ${HAS_EFFECT} })`);
  await chrome.evaluate(`window.__shell.start()`);
  await chrome.waitFor(`window.__shell.picture.display.copies >= ${b.copies + 3}`, 15000, 'copies after start()');
  if (a !== b.copies || !b.cls) throw new Error(`after stop() ${a}, later ${JSON.stringify(b)}`);
};
checks['an effect chosen after the game has ended is not drawn over and over'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_VIDEO_SHELL(true));
  await chrome.evaluate(`window.__shell.stop()`);
  await chrome.evaluate(`(() => { const e = document.getElementById('effect'); e.value = 'grayscale'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await chrome.waitFor(`!!window.__shell.picture.display`, 15000, 'the display');
  await sleep(400);
  const got = await chrome.evaluate(`window.__shell.picture.display.copies`);
  if (got !== 0) throw new Error(`${got} frames were drawn after the game had ended`);
};
checks['a lost display context comes back with the effect'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await sleep(400);
  await chrome.evaluate(`(() => { const gl = document.querySelector('#frame canvas.display').getContext('webgl2'); window.__lose = gl.getExtension('WEBGL_lose_context'); window.__lose.loseContext(); })()`);
  await sleep(300);
  const lost = await chrome.evaluate(`({ hidden: document.querySelector('#frame canvas.display').hidden, cls: ${HAS_EFFECT} })`);     // (a lost context shows black: the game's own canvas shows meanwhile)
  await chrome.evaluate(`window.__lose.restoreContext()`);
  await sleep(600);
  const got = await chrome.evaluate(`({ px: ${DISPLAY_PIXELS}, problems: window.__problems, errors: window.__errors, hidden: document.querySelector('#frame canvas.display').hidden, cls: ${HAS_EFFECT} })`);
  if (!lost.hidden || lost.cls || got.hidden || !got.cls || !isGrey(got.px.left) || !isGrey(got.px.right) || got.problems.length || got.errors.length) throw new Error(`while lost ${JSON.stringify(lost)}, after ${JSON.stringify(got)}`);
};
const LOSE_DISPLAY = `document.querySelector('#frame canvas.display').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()`;
const displayDrawn = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await chrome.waitFor(`window.__display.copies >= 1`, 15000, 'the first copy');
};
checks['a display context lost before the browser says so turns no effect off'] = async () => {
  await displayDrawn();
  // (the event kept from the display, as between the loss and the browser's word of it; an effect whose program is not made yet is then asked for)
  await chrome.evaluate(`(() => { document.addEventListener('webglcontextlost', (e) => { e.preventDefault(); e.stopPropagation(); }, true); ${LOSE_DISPLAY}; window.__display.show('crt'); })()`);
  await sleep(400);
  const got = await chrome.evaluate(`({ problems: window.__problems, errors: window.__errors })`);
  if (got.problems.length || got.errors.length) throw new Error(JSON.stringify(got));
};
checks['a display context that does not come back is made anew when an effect is chosen'] = async () => {
  await displayDrawn();
  await chrome.evaluate(LOSE_DISPLAY);
  await sleep(300);
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await sleep(600);
  const got = await chrome.evaluate(`({ px: ${DISPLAY_PIXELS}, canvases: document.querySelectorAll('#frame canvas.display').length, hidden: document.querySelector('#frame canvas.display').hidden, cls: ${HAS_EFFECT}, problems: window.__problems, errors: window.__errors })`);
  if (got.canvases !== 1 || got.hidden || !got.cls || !isGrey(got.px.left) || got.problems.length || got.errors.length) throw new Error(JSON.stringify(got));
};
checks['a display taken away hears no more of its context'] = async () => {
  await displayDrawn();
  await chrome.evaluate(`window.__display.destroy()`);
  await sleep(300);
  const got = await chrome.evaluate(`({ errors: window.__errors, canvases: document.querySelectorAll('#frame canvas.display').length })`);
  if (got.errors.length || got.canvases) throw new Error(JSON.stringify(got));
};
checks['a game that loses its own context leaves the effect on, which goes on when the game draws again'] = async () => {
  await displayDrawn();
  await chrome.evaluate(`(() => { const g = document.getElementById('g'); g.addEventListener('webglcontextlost', (e) => e.preventDefault()); window.__lose = g.getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext(); })()`);
  await sleep(300);
  await chrome.evaluate(`window.__lose.restoreContext()`);
  await sleep(600);
  const got = await chrome.evaluate(`({ px: ${DISPLAY_PIXELS}, cls: ${HAS_EFFECT}, problems: window.__problems, errors: window.__errors })`);
  if (!got.cls || !isGrey(got.px.left) || !isGrey(got.px.right) || got.problems.length || got.errors.length) throw new Error(JSON.stringify(got));
};

// The 320x200 picture's renderers, with a module that holds one picture: the left half palette index 1 (red), the right half 2 (blue).
const MAKE_320 = (renderer) => `(async () => {
  localStorage.clear();
  localStorage.setItem('t.renderer.pick', '${renderer}');
  localStorage.setItem('t.scaling', 'pixel');
  const HEAPU8 = new Uint8Array(16 + 64000 + 768);
  for (let i = 0; i < 64000; i++) HEAPU8[16 + i] = i % 320 < 160 ? 1 : 2;
  HEAPU8.set([63, 0, 0, 0, 0, 63], 16 + 64000 + 3);
  const { createShell } = await import('/web/shell.js');
  const shell = createShell({ id: 't', stage: { label: 'G', model: '', about: '' }, bar: {}, steering: {}, touch: {} });
  shell.show();
  shell.video.attach({ HEAPU8, _wasm_get_fb: () => 16, _wasm_get_pal: () => 16 + 64000 });
  window.__shell = shell;
  window.__toasts = [];
  new MutationObserver(() => window.__toasts.push(shell.el.toast.textContent)).observe(shell.el.toast, { childList: true });
})()`;
const KIND = `(window.__shell.video.renderer?.kind ?? 'canvas2d')`;
const inKind = (kind, when = '') => chrome.waitFor(`${KIND} === '${kind}'`, 15000, `the ${kind} renderer${when}`);
const CONTEXT_OF = (kind) => `document.querySelector('#frame canvas.gl-screen[data-renderer="${kind}"]').getContext('${kind}').getExtension('WEBGL_lose_context')`;
const CHOOSE_RENDERER = (name) => `(() => { const s = window.__shell.el.renderer; s.value = '${name}'; s.dispatchEvent(new Event('change')); })()`;
// the renderer in use, the canvases that show, the colour it drew a quarter across, and the player's choice as it is kept
const PICTURE_NOW = `(() => {
  window.__shell.video.redraw();
  const r = window.__shell.video.renderer;
  const out = { kind: r?.kind ?? 'canvas2d', pick: localStorage.getItem('t.renderer.pick'), shown: [...document.querySelectorAll('#frame canvas.gl-screen')].filter((c) => c.style.display !== 'none').map((c) => c.dataset.renderer), px: null };
  if (r) { const a = new Uint8Array(4), gl = r.canvas.getContext(r.kind); gl.readPixels(r.canvas.width >> 2, r.canvas.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a); out.px = [...a.slice(0, 3)]; }
  return out;
})()`;
const isRed = (p) => !!p && p[0] > 200 && p[1] < 60 && p[2] < 60;
const lost320 = async () => {
  await fresh();
  await chrome.evaluate(MAKE_320('webgl2'));
  await inKind('webgl2');
  await chrome.evaluate(`(() => { window.__lose = ${CONTEXT_OF('webgl2')}; window.__toasts.length = 0; window.__lose.loseContext(); })()`);
  await inKind('webgl');
};
checks['a 320x200 renderer that loses its context is left, and taken back when the context returns'] = async () => {
  await lost320();
  const meanwhile = await chrome.evaluate(PICTURE_NOW);
  await chrome.evaluate(`window.__lose.restoreContext()`);
  await inKind('webgl2', ' to come back with its context');
  const after = await chrome.evaluate(PICTURE_NOW);
  const toasts = await chrome.evaluate(`window.__toasts`);
  if (meanwhile.pick !== 'webgl2' || !isRed(meanwhile.px) || after.pick !== 'webgl2' || !isRed(after.px) || after.shown.join() !== 'webgl2') throw new Error(JSON.stringify({ meanwhile, after }));
  if (!toasts.some((t) => /WebGL 2 was lost/.test(t)) || !toasts.some((t) => /WebGL 2 is back/.test(t))) throw new Error(`the player was told ${JSON.stringify(toasts)}`);
};
checks['a 320x200 renderer whose context stays lost can be chosen again'] = async () => {
  await lost320();
  await chrome.evaluate(CHOOSE_RENDERER('webgl2'));
  await sleep(500);
  const got = await chrome.evaluate(PICTURE_NOW);
  if (got.kind !== 'webgl2' || !isRed(got.px)) throw new Error(JSON.stringify(got));
};
checks['a renderer chosen after a loss stays when the lost context returns'] = async () => {
  await lost320();
  await chrome.evaluate(CHOOSE_RENDERER('canvas2d'));
  await inKind('canvas2d');
  await chrome.evaluate(`window.__lose.restoreContext()`);
  await sleep(600);
  const got = await chrome.evaluate(PICTURE_NOW);
  if (got.kind !== 'canvas2d' || got.pick !== 'canvas2d' || got.shown.length) throw new Error(JSON.stringify(got));
};
checks['the loss of a 320x200 renderer that is not in use changes nothing and says nothing'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_320('webgl2'));
  await inKind('webgl2');
  await chrome.evaluate(`window.__lose = ${CONTEXT_OF('webgl2')}`);
  await chrome.evaluate(CHOOSE_RENDERER('webgl'));
  await inKind('webgl');
  await sleep(200);
  await chrome.evaluate(`(() => { window.__toasts.length = 0; window.__warned = []; const was = console.warn; console.warn = (...a) => { window.__warned.push(a.join(' ')); was(...a); }; window.__lose.loseContext(); })()`);
  await sleep(500);
  const got = await chrome.evaluate(`({ toasts: window.__toasts, warned: window.__warned, kind: ${KIND} })`);
  if (got.kind !== 'webgl' || got.toasts.length || got.warned.some((t) => /using/.test(t))) throw new Error(JSON.stringify(got));
};
checks['a 320x200 renderer lost again and again is said to be lost once each time'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_320('webgl2'));
  await inKind('webgl2');
  await chrome.evaluate(`(() => { window.__warned = []; const was = console.warn; console.warn = (...a) => { window.__warned.push(a.join(' ')); was(...a); }; window.__lose = ${CONTEXT_OF('webgl2')}; })()`);
  for (let i = 0; i < 3; i++) {
    await chrome.evaluate(`window.__lose.loseContext()`);
    await inKind('webgl');
    await chrome.evaluate(`window.__lose.restoreContext()`);
    await inKind('webgl2', ' to come back with its context');
  }
  const said = await chrome.evaluate(`window.__warned.filter((t) => t.includes('the webgl2 renderer lost')).length`);
  if (said !== 3) throw new Error(`three losses were said ${said} times`);
};
checks['the frame rate of a game that has stopped is no longer shown'] = async () => {
  const READOUT = `document.getElementById('fps').textContent + document.getElementById('stats').textContent`;
  const left = {};
  for (const [kind, make] of [['its own canvas', MAKE_SHELL(false)], ['320x200', MAKE_320('canvas2d')]]) {
    await fresh();
    await chrome.evaluate(make);
    if (kind === '320x200') await chrome.evaluate(`(() => { window.__shell.core.running = true; window.__shell.video.start(); })()`);
    await chrome.waitFor(`/fps/.test(document.getElementById('fps').textContent)`, 15000, `a frame rate (${kind})`);
    await chrome.evaluate(`window.__shell.stop()`);
    await sleep(1200);
    left[kind] = await chrome.evaluate(READOUT);
  }
  if (Object.values(left).some(Boolean)) throw new Error(`still shown: ${JSON.stringify(left)}`);
};
// A WebGPU that stands in for the card's (the Chrome of these checks may have none): every call gives another stand-in, and the device is lost when the check says so.
const FAKE_GPU = `(() => {
  const any = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 4096 : k in t ? t[k] : (t[k] = any())), apply: () => any() });
  window.__devices = [];
  const adapter = { limits: any(), features: new Set(), requestDevice: async () => {
    let lose;
    const known = { lost: new Promise((r) => { lose = r; }) };
    window.__devices.push({ lose: () => lose({ reason: 'unknown' }) });
    return new Proxy(known, { get: (t, k) => (k === 'then' ? undefined : k in t ? t[k] : (t[k] = any())) });
  } };
  Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter: async () => adapter, getPreferredCanvasFormat: () => 'bgra8unorm' } });
  for (const name of ['GPUTextureUsage', 'GPUBufferUsage', 'GPUShaderStage', 'GPUMapMode']) window[name] ??= any();
  const was = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgpu' ? any() : was.call(this, kind, ...rest); };
})()`;
const lostGpu = async () => {
  await fresh();
  await chrome.evaluate(FAKE_GPU);
  await chrome.evaluate(MAKE_320('webgpu'));
  await inKind('webgpu');
  await chrome.evaluate(`window.__devices.at(-1).lose()`);
  await inKind('webgl2');
};
checks['a WebGPU renderer whose device is lost is left, and made again'] = async () => {
  await lostGpu();
  await inKind('webgpu', ' to be made again');
  const got = await chrome.evaluate(`({ devices: window.__devices.length, pick: localStorage.getItem('t.renderer.pick') })`);
  if (got.devices !== 2 || got.pick !== 'webgpu') throw new Error(JSON.stringify(got));
};
checks['a WebGPU device that is lost again at once is not asked for a third time'] = async () => {
  await lostGpu();
  await inKind('webgpu', ' to be made again');
  await chrome.evaluate(`window.__devices.at(-1).lose()`);
  await inKind('webgl2');
  await sleep(3000);
  const got = await chrome.evaluate(`({ devices: window.__devices.length, kind: ${KIND} })`);
  if (got.devices !== 2 || got.kind !== 'webgl2') throw new Error(JSON.stringify(got));
};
checks['the display canvas shows only once it has drawn: the game\'s canvas is not covered by black while the effect compiles'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  const at = await chrome.evaluate(`(() => { window.__display.show('grayscale'); return document.querySelector('#frame canvas.display').hidden; })()`);
  await chrome.waitFor(`window.__display.copies >= 1`, 15000, 'the first copy');
  const after = await chrome.evaluate(`document.querySelector('#frame canvas.display').hidden`);
  await fresh();
  await chrome.evaluate(SYNTH(0, 0));
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await sleep(400);
  const empty = await chrome.evaluate(`document.querySelector('#frame canvas.display').hidden`);
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  await chrome.evaluate(`window.__display.pause()`);
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await sleep(400);
  const paused = await chrome.evaluate(`document.querySelector('#frame canvas.display').hidden`);
  if (!at || after || !empty || !paused) throw new Error(`hidden at show ${at}, after the first copy ${after}, with a 0x0 game canvas ${empty}, paused ${paused}`);
};
checks['a frame that comes back after it had no box is drawn at its size at once, not at 1x1 for a frame'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  await chrome.evaluate(`(() => { window.__draws = []; const was = WebGL2RenderingContext.prototype.drawArrays; WebGL2RenderingContext.prototype.drawArrays = function (...a) { window.__draws.push([this.canvas.width, this.canvas.height]); return was.apply(this, a); }; })()`);
  await chrome.evaluate(`window.__display.show('grayscale')`);
  await chrome.waitFor(`window.__display.copies >= 3`, 15000, 'three copies');
  await chrome.evaluate(`document.getElementById('frame').style.display = 'none'`);
  await sleep(400);
  await chrome.evaluate(`(() => { window.__draws.length = 0; document.getElementById('frame').style.display = ''; })()`);
  await chrome.waitFor(`window.__draws.length >= 5`, 15000, 'draws after the box is back');
  const draws = await chrome.evaluate(`window.__draws.slice()`);
  if (draws.some(([w, h]) => w < 100 || h < 100)) throw new Error(`draws after the box came back: ${JSON.stringify(draws.slice(0, 4))}`);
};
checks['Import data gives the limits of the game to the ZIP reader: a file over them is refused by name, before anything is read'] = async () => {
  await fresh();
  const got = await chrome.evaluate(`(async () => {
    const { buildStage } = await import('/web/dom.js');
    const { createCore } = await import('/web/core.js');
    const { createBar } = await import('/web/bar.js');
    const { makeZip } = await import('/web/zip.js');
    buildStage(document.querySelector('main'), { canvas: document.getElementById('g'), label: 'Game', model: '', about: '' });
    const core = createCore({ id: 't', canvas: document.getElementById('g') });
    const calls = { read: 0, alerts: [] };
    createBar(core, { data: {
      available: () => true, files: async () => [], accept: '.zip', limits: { maxSize: 5, maxTotal: 1000 },
      importable: () => true,
      read: async () => { calls.read++; return { lines: [], later: [], unusable: [], parts: {} }; },
      apply: async () => {},
    } });
    window.alert = (message) => calls.alerts.push(message);
    const zip = makeZip([{ name: 'hc/valve/save/q.sav', bytes: new Uint8Array(10) }]);
    const transfer = new DataTransfer();
    transfer.items.add(new File([zip], 'export.zip'));
    const input = document.getElementById('pick-import');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 600));
    return calls;
  })()`);
  if (got.read !== 0 || got.alerts.length !== 1 || !/q\.sav is too large/.test(got.alerts[0])) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['a canvas game fills its frame in fullscreen, whatever the shape of the picture in its canvas is: a canvas that has not caught up with the new size is stretched, not taller than the screen'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));                                     // (a 4:3 picture, in a window that is wider: the shape the game's canvas has until the game has taken the new size)
  const got = await chrome.evaluate(`(() => {
    const frame = document.getElementById('frame'), canvas = document.getElementById('g');
    frame.style.cssText = '';
    const rect = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
    const windowed = { frame: rect(frame), canvas: rect(canvas) };
    frame.classList.add('browser-full');
    return { windowed, full: { frame: rect(frame), canvas: rect(canvas) }, inner: [innerWidth, innerHeight] };
  })()`);
  if (JSON.stringify(got.full.canvas) !== JSON.stringify(got.full.frame) || got.full.frame[2] !== got.inner[0] || got.full.frame[3] !== got.inner[1]) {
    throw new Error(`in fullscreen the frame is ${JSON.stringify(got.full.frame)} and the canvas ${JSON.stringify(got.full.canvas)} of a window ${JSON.stringify(got.inner)}`);
  }
};
checks['with an effect on the game still gets the pointer and the focus: the display is no target and the game\'s canvas takes the focus'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  await chrome.evaluate(`window.__display.show('crt')`);
  await sleep(300);
  const got = await chrome.evaluate(`(() => {
    const r = document.getElementById('frame').getBoundingClientRect();
    const g = document.getElementById('g');
    g.blur();
    g.focus();
    return { hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.id, focused: document.activeElement === g };
  })()`);
  if (got.hit !== 'g' || !got.focused) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['an effect that does not exist is told to onProblem and draws nothing, with no error'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  await chrome.evaluate(`window.__display.show('bogus')`);
  await sleep(400);
  const got = await chrome.evaluate(`({ copies: window.__display.copies, problems: window.__problems, errors: window.__errors, cls: document.getElementById('frame').classList.contains('effect') })`);
  if (got.copies !== 0 || got.problems.length !== 1 || got.errors.length || got.cls) throw new Error(`got ${JSON.stringify(got)}`);
};
checks['the display draws after the game in every frame, also when the effect was saved and the game\'s own loop starts later'] = async () => {
  await fresh();
  const got = await chrome.evaluate(`(async () => {
    localStorage.clear();
    localStorage.setItem('t.effect', 'grayscale');
    const frames = new Map();                                  // the time of a frame -> the loops that ran in it, in order
    const original = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => original((now) => {
      if (callback.name === 'draw' || callback.name === 'tick') { if (!frames.has(now)) frames.set(now, []); frames.get(now).push(callback.name); }
      return callback(now);
    });
    const { createCanvasShell } = await import('/web/canvas-shell.js');
    const g = document.getElementById('g');
    window.__shell = createCanvasShell({ id: 't', canvas: g, stage: { label: 'Game' }, sdl: false });
    window.__shell.show();
    window.__shell.start();                                    // a saved effect: the display's loop starts now
    await new Promise((resolve) => setTimeout(resolve, 500));
    g.width = 64; g.height = 48;                               // the game starts later, as the engine does (after a click and a download)
    const gl = g.getContext('webgl2', { alpha: false, preserveDrawingBuffer: false });
    const draw = () => { gl.clearColor(1, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); requestAnimationFrame(draw); };
    requestAnimationFrame(draw);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return [...frames.values()].filter((labels) => labels.includes('draw') && labels.includes('tick')).slice(1);     // (not the frame the game's loop started in: the display's callback for it was asked for before the game was there)
  })()`);
  const wrong = got.filter((labels) => labels.indexOf('draw') > labels.indexOf('tick'));
  if (got.length < 10 || wrong.length) throw new Error(`${got.length} frames had both loops; in ${wrong.length} of them the display ran before the game: ${JSON.stringify(got.slice(0, 3))}`);
};
checks['every one of the 21 effects compiles in WebGL 2 and draws a frame'] = async () => {
  await fresh();
  await chrome.evaluate(SYNTH(640, 480));
  const names = await chrome.evaluate(`import('/web/effect-shaders.js').then((m) => m.EFFECT_NAMES)`);
  const bad = [];
  for (const name of names) {
    const was = await chrome.evaluate(`window.__display.copies`);
    await chrome.evaluate(`window.__display.show(${JSON.stringify(name)})`);
    try { await chrome.waitFor(`window.__display.copies > ${was} || window.__problems.length`, 15000, name); } catch { bad.push(`${name}: no frame`); continue; }
    const problems = await chrome.evaluate(`window.__problems.splice(0)`);
    if (problems.length) bad.push(`${name}: ${problems.join('; ')}`);
  }
  const errors = await chrome.evaluate(`window.__errors`);
  if (names.length !== 21 || bad.length || errors.length) throw new Error(`${names.length} effects, trouble: ${JSON.stringify(bad)}, errors ${JSON.stringify(errors)}`);
};
// The browser says that the ratio changed (the window moved to another screen) through matchMedia(resolution) `change` events, which a Chrome driven over the protocol does
// not fire when the ratio is emulated: the listeners that the page asks for are caught, and the event is sent to them by hand after the ratio has been changed.
const CAPTURE_RATIO_QUERIES = `(() => {
  window.__ratio = [];
  const original = window.matchMedia.bind(window);
  window.matchMedia = (query) => {
    const list = original(query);
    const add = list.addEventListener.bind(list);
    list.addEventListener = (type, fn, ...rest) => { if (type === 'change' && /resolution/.test(query)) window.__ratio.push({ query, fn }); return add(type, fn, ...rest); };
    return list;
  };
})()`;
const MOVE_TO_ANOTHER_SCREEN = `(() => { const asked = window.__ratio.splice(0); for (const { fn } of asked) fn(new Event('change')); return { listeners: asked.map((a) => a.query), again: window.__ratio.map((a) => a.query) }; })()`;
checks['a change of the device pixel ratio with the same box (the window moved to another screen) resizes the display, and the game is not asked again: its size is in CSS pixels'] = async () => {
  await fresh();
  try {
    await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await sleep(200);
    await chrome.evaluate(CAPTURE_RATIO_QUERIES);
    await chrome.evaluate(SYNTH(640, 480));
    await chrome.evaluate(`window.__display.show('grayscale')`);
    await chrome.waitFor(`window.__display.copies >= 2`, 15000, 'two copies');
    const size = `document.querySelector('#frame canvas.display').width + 'x' + document.querySelector('#frame canvas.display').height`;
    const first = await chrome.evaluate(size);
    await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });   // the same box, another ratio
    const moved = await chrome.evaluate(MOVE_TO_ANOTHER_SCREEN);
    await sleep(500);
    const second = await chrome.evaluate(size);
    // the game is told a size in CSS pixels, which the ratio does not change
    await fresh();
    await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await sleep(200);
    await chrome.evaluate(CAPTURE_RATIO_QUERIES);
    await chrome.evaluate(MAKE_VIDEO_SHELL(true, { 't.picturesize': '3' }));
    await chrome.evaluate(`document.getElementById('frame').style.cssText = 'width: 800px; height: 450px; min-width: 0'`);      // (a box that does not follow the window: only the ratio changes)
    await sleep(300);
    await chrome.evaluate(`window.__shell.picture.apply()`);
    const asked1 = await chrome.evaluate(`window.__asked.slice()`);
    await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
    const moved2 = await chrome.evaluate(MOVE_TO_ANOTHER_SCREEN);      // (what listens for the ratio is told, and has nothing to ask the game: its size is in CSS pixels)
    await sleep(600);
    const asked2 = await chrome.evaluate(`({ asked: window.__asked.slice(), want: ${EXPECT_ASK(3)}, dpr: devicePixelRatio })`);
    if (first !== '800x450' || second !== '1600x900' || moved.listeners[0] !== '(resolution: 1dppx)' || moved.again[0] !== '(resolution: 2dppx)'
      || asked1.length !== 1 || asked2.dpr !== 2 || asked2.asked.length !== 1 || !ask(asked2.asked[0], asked2.want)) {
      throw new Error(`display ${first} then ${second} (${JSON.stringify(moved)}), asked ${JSON.stringify(asked1)} then ${JSON.stringify(asked2)} (${JSON.stringify(moved2)})`);
    }
  } finally {
    await chrome.send('Emulation.clearDeviceMetricsOverride');
  }
};
checks['the display is the size of the frame in device pixels, and follows the frame'] = async () => {
  await fresh();
  try {
    await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1.5, mobile: false });
    await sleep(200);
    await chrome.evaluate(SYNTH(640, 480));
    await chrome.evaluate(`window.__display.show('grayscale')`);
    await sleep(400);
    const first = await chrome.evaluate(`document.querySelector('#frame canvas.display').width + 'x' + document.querySelector('#frame canvas.display').height`);
    await chrome.evaluate(`document.getElementById('frame').style.width = '400px'`);
    await sleep(500);
    const second = await chrome.evaluate(`document.querySelector('#frame canvas.display').width + 'x' + document.querySelector('#frame canvas.display').height`);
    if (first !== '1200x675' || second !== '600x675') throw new Error(`got ${first} then ${second}, expected 1200x675 then 600x675`);
  } finally {
    await chrome.send('Emulation.clearDeviceMetricsOverride');
  }
};

// the logo of About Emupedia by the date of the page's clock (the page gets a Date that starts at the given local time and goes on from there, until the next navigation after the script is removed)
checks['About Emupedia, the bar and the minimal bar have the standard logo, and the Christmas one from December 20 (December 19 in a leap year) to December 31, and each file loads'] = async () => {
  const days = [['2026-12-19T23:50:00', 'emupedia-logo.svg'], ['2026-12-20T00:10:00', 'emupedia-logo-xmas.svg'], ['2026-12-31T23:50:00', 'emupedia-logo-xmas.svg'], ['2027-01-01T00:10:00', 'emupedia-logo.svg'],
    ['2028-12-18T23:50:00', 'emupedia-logo.svg'], ['2028-12-19T00:10:00', 'emupedia-logo-xmas.svg']];
  const got = [];
  for (const [when] of days) {
    const { identifier } = await chrome.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => { const Real = Date, base = new Real('${when}').getTime(), start = Real.now(); globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(base + (Real.now() - start)); } static now() { return base + (Real.now() - start); } }; })();`,
    });
    try {
      await fresh();
      await chrome.evaluate(BUILD_DOS);
      got.push(await chrome.evaluate(`(async () => { const i = document.querySelector('#help-about [data-about="emupedia"] img.about-logo'); const bar = document.querySelector('#b-logo img.bar-logo'), mini = document.querySelector('#b-mini img.bar-logo'); await Promise.all([i, bar, mini].map((x) => x.decode().catch(() => { /* said by loaded */ }))); const ok = (x) => x.complete && x.naturalWidth > 0; return { file: i.src.split('/').pop(), loaded: ok(i), bar: bar.src.split('/').pop(), mini: mini.src.split('/').pop(), barLoaded: ok(bar) && ok(mini) }; })()`));
    } finally {
      await chrome.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    }
  }
  await fresh();
  const wrong = days.map(([when, file], n) => (got[n].file !== file || !got[n].loaded || got[n].bar !== file || got[n].mini !== file || !got[n].barLoaded ? `${when}: ${JSON.stringify(got[n])}, expected ${file} in About, the bar and the minimal bar` : '')).filter(Boolean);
  if (wrong.length) throw new Error(wrong.join('\n      '));
};

checks['a display context lost in the middle of a compile turns no effect off'] = async () => {
  await displayDrawn();
  await chrome.evaluate(`(() => {
    const gl = document.querySelector('#frame canvas.display').getContext('webgl2'), lose = gl.getExtension('WEBGL_lose_context'), was = gl.compileShader.bind(gl);
    gl.compileShader = (shader) => { gl.compileShader = was; lose.loseContext(); was(shader); };
    window.__display.show('crt');
  })()`);
  await sleep(400);
  const got = await chrome.evaluate(`({ problems: window.__problems, errors: window.__errors })`);
  if (got.problems.length || got.errors.length) throw new Error(JSON.stringify(got));
};
// The card's side knows that a context is going before the page does: a compile fails while isContextLost() still says no, and the event comes some milliseconds later (seen with a driver reset).
// Here the next compile that is asked about fails so, and the context is taken away 5 ms later (__lose, so that it can be given back).
const COMPILE_GOES = (gl) => `(() => {
  const gl = ${gl}, lose = window.__lose = gl.getExtension('WEBGL_lose_context'), was = gl.getShaderParameter.bind(gl);
  gl.getShaderParameter = (shader, name) => { if (name !== gl.COMPILE_STATUS) return was(shader, name); gl.getShaderParameter = was; setTimeout(() => lose.loseContext(), 5); return false; };
})()`;
// a compile that fails for good, as on a card that cannot do it
const COMPILE_FAILS = (gl) => `(() => { const gl = ${gl}, was = gl.getShaderParameter.bind(gl); gl.getShaderParameter = (shader, name) => (name === gl.COMPILE_STATUS ? false : was(shader, name)); })()`;
const DISPLAY_GL = `document.querySelector('#frame canvas.display').getContext('webgl2')`;
const DISPLAY_SHOWS = `({ cls: ${HAS_EFFECT}, hidden: document.querySelector('#frame canvas.display').hidden })`;
checks['a compile that fails before the display hears that its context is going turns no effect and no scaler off'] = async () => {
  const failed = [];
  for (const name of ['crt', 'epx']) {
    await displayDrawn();
    await chrome.evaluate(COMPILE_GOES(DISPLAY_GL));
    await chrome.evaluate(`window.__display.show('${name}')`);
    await chrome.waitFor(`${DISPLAY_GL}.isContextLost()`, 15000, `the loss (${name})`);
    await sleep(300);
    const before = await chrome.evaluate(`window.__display.copies`);
    await chrome.evaluate(`window.__lose.restoreContext()`);
    await sleep(1500);
    const got = { ...await chrome.evaluate(DISPLAY_SHOWS), ...await chrome.evaluate(`({ problems: window.__problems, errors: window.__errors, drawn: window.__display.copies - ${before} })`) };
    if (got.problems.length || got.errors.length || !got.drawn || !got.cls || got.hidden) failed.push(`${name}: ${JSON.stringify(got)}`);
  }
  if (failed.length) throw new Error(failed.join('; '));
};
checks['an effect that really does not compile is still said so, once, and the game shows meanwhile'] = async () => {
  await displayDrawn();
  await chrome.evaluate(COMPILE_FAILS(DISPLAY_GL));
  await chrome.evaluate(`window.__display.show('crt')`);
  await sleep(200);
  const meanwhile = await chrome.evaluate(DISPLAY_SHOWS);
  await chrome.waitFor(`window.__problems.length > 0`, 5000, 'the problem to be told');
  await sleep(1500);
  const problems = await chrome.evaluate(`window.__problems`);
  if (meanwhile.cls || !meanwhile.hidden || problems.length !== 1 || !/does not work/.test(problems[0])) throw new Error(JSON.stringify({ meanwhile, problems }));
};
// a 320x200 renderer asked to draw by the check itself; what it throws, at once or later, is kept in __errors
const renderer320 = async () => {
  await fresh();
  await chrome.evaluate(MAKE_320('webgl2'));
  await inKind('webgl2');
  await chrome.evaluate(`(() => { window.__errors = []; addEventListener('error', (e) => window.__errors.push(e.message)); window.__try = (run) => { try { run(); } catch (e) { window.__errors.push(e.message); } }; })()`);
};
const RENDERER_GL = `window.__shell.video.renderer.canvas.getContext('webgl2')`;
const SCALED_FRAME = `window.__shell.video.renderer.draw({ cw: 640, ch: 400, algo: 'epx', scale: 2, top: 'src', smooth: false, draws: [{ mode: 0, tex: 'pic', dst: [0, 0, 640, 400], src: [0, 0, 1, 1] }], effect: null })`;
const DEPIXELIZED = `window.__shell.video.renderer.depixelRender(new Uint32Array(64000), {}, 2)`;           // (its graph is read only once its program is made)
// runs the scaler and the depixelizer on a renderer of its own each, after `lose` of the check, and tells what either threw
const throwsNothing = async (script) => {
  const thrown = {};
  for (const [what, run] of [['the scaler', SCALED_FRAME], ['the depixelizer', DEPIXELIZED]]) {
    await renderer320();
    await chrome.evaluate(script(run));
    await sleep(1500);
    const errors = await chrome.evaluate(`window.__errors`);
    if (errors.length) thrown[what] = errors;
  }
  if (Object.keys(thrown).length) throw new Error(JSON.stringify(thrown));
};
checks['a 320x200 renderer asked to draw before it hears that its context is lost throws nothing'] = async () => {
  await throwsNothing((run) => `(() => { ${RENDERER_GL}.getExtension('WEBGL_lose_context').loseContext(); window.__try(() => ${run}); })()`);
};
checks['a compile that fails as a 320x200 context goes throws nothing'] = async () => {
  await throwsNothing((run) => `(() => { ${COMPILE_GOES(RENDERER_GL)}; window.__try(() => ${run}); })()`);
};
checks['a scaler that really does not compile on a 320x200 renderer is still thrown'] = async () => {
  await renderer320();
  await chrome.evaluate(COMPILE_FAILS(RENDERER_GL));
  await chrome.evaluate(`window.__try(() => ${SCALED_FRAME})`);
  await chrome.waitFor(`window.__errors.some((message) => /shader:/.test(message))`, 5000, 'the failure to be thrown');
};
checks['the message of a game that has ended is over whatever the page has put over the picture'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_SHELL(false));
  const got = await chrome.evaluate(`(() => {
    const layer = document.createElement('div');
    layer.style.cssText = 'position: absolute; inset: 0; z-index: 12; background: green';          // (a movie, or a layer of touch controls)
    document.getElementById('frame').append(layer);
    window.__shell.showEnd('Graphics lost', 'Restart to play on.');
    const r = document.getElementById('overlay').getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 3);
    return { onTop: !!at.closest('#overlay'), found: at.id || at.tagName };
  })()`);
  if (!got.onTop) throw new Error(`under ${got.found}`);
};
checks['a game that has ended lets go of a captured mouse, so that Restart can be clicked'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_SHELL(false));
  const got = await chrome.evaluate(`(() => {
    let exits = 0;
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => document.getElementById('g') });
    document.exitPointerLock = () => { exits++; };
    window.__shell.showEnd('Game ended', '');
    return exits;
  })()`);
  if (got !== 1) throw new Error(`the pointer was let go ${got} times`);
};

// The last ones: they end the graphics process of this Chrome, as a driver reset can, and every WebGL context and 2D picture of the page is lost with it.
// (a picture of the check's own, on the card, says when the process is back: not every canvas of the page has one to lose)
const crashed = async () => {
  await chrome.evaluate(`(() => { window.__back = 0; const c = window.__witness = document.createElement('canvas'); c.width = c.height = 512; c.getContext('2d').fillRect(0, 0, 512, 512); c.addEventListener('contextrestored', () => window.__back++); })()`);
  await chrome.crashGpu();
  await chrome.waitFor(`window.__back > 0`, 30000, 'the graphics process to come back');
  await sleep(1000);
};
checks['a 320x200 picture on the 2D canvas, and its scanlines, are drawn again after the graphics process crashes'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_320('canvas2d'));
  await chrome.evaluate(`window.__shell.video.redraw()`);
  await sleep(500);
  await crashed();                                     // (the picture is read only afterwards: a canvas that is read often is kept off the graphics card)
  const got = await chrome.evaluate(`(() => {
    const c = window.__shell.el.canvas, m = window.__shell.el.scanmask, rows = m.getContext('2d').getImageData(0, 0, 1, 2).data;
    return { picture: [...c.getContext('2d').getImageData(c.width >> 2, c.height >> 1, 1, 1).data.slice(0, 3)], scanlines: [rows[3], rows[7]] };
  })()`);
  if (!isRed(got.picture) || got.scanlines.join() !== '255,255') throw new Error(JSON.stringify(got));
};
checks['a 320x200 renderer is taken back after the graphics process crashes'] = async () => {
  await fresh();
  await chrome.evaluate(MAKE_320('webgl2'));
  await inKind('webgl2');
  await crashed();
  await inKind('webgl2', ' to come back after the crash');
  const got = await chrome.evaluate(PICTURE_NOW);
  if (!isRed(got.px) || got.pick !== 'webgl2' || got.shown.join() !== 'webgl2') throw new Error(JSON.stringify(got));
};
checks['a screen effect comes back after the graphics process crashes'] = async () => {
  await displayDrawn();
  await chrome.evaluate(`document.getElementById('g').addEventListener('webglcontextlost', (e) => e.preventDefault())`);          // (the game brings its own canvas back)
  await crashed();
  const got = await chrome.evaluate(`({ px: ${DISPLAY_PIXELS}, cls: ${HAS_EFFECT}, problems: window.__problems, errors: window.__errors })`);
  if (!got.cls || !got.px || !isGrey(got.px.left) || !isGrey(got.px.right) || got.problems.length || got.errors.length) throw new Error(JSON.stringify(got));
};

let failed = 0, ran = 0;
const record = {};
try {
  const unknown = [...(NAMES ?? [])].filter((name) => !(name in checks));
  if (unknown.length) throw new Error(`there is no check named ${unknown.join(' | ')}`);
  for (const [name, run] of Object.entries(checks)) {
    if ((ONLY && !name.includes(ONLY)) || (NAMES && !NAMES.has(name))) continue;
    const before = [...onPage], start = Date.now();
    asked = new Set(); firstAsked = null; takeReads();
    let ok = true;
    ran++;
    try { await run(); console.log(`ok    ${name}`); } catch (e) { ok = false; failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
    // (a check that goes on with the page of the one before it has that page's files too)
    record[name] = { ok, ms: Date.now() - start, files: [...new Set([...asked, ...takeReads(), ...(firstAsked === '/check.html' ? [] : before)])].sort() };
  }
} finally {
  await chrome.close();
  await server.close();
  if (RECORD) fs.writeFileSync(RECORD, JSON.stringify(record));
}
console.log(failed ? `${failed} failed` : `${ran} passed`);
process.exit(failed ? 1 : 0);

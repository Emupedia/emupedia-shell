// Checks which keys web/page.js asks the browser to keep for the game in fullscreen (Keyboard Lock), with fakes, no browser.   node tools/page-test.mjs
import assert from 'node:assert/strict';

// the page as page.js finds it: a document, a navigator with a keyboard that records its locks, and the listeners it adds to window
const locks = [];
let unlocks = 0;
const documentListeners = {};
globalThis.addEventListener = () => {};
globalThis.confirm = () => true;
globalThis.document = {
  fullscreenElement: null,
  addEventListener: (type, fn) => { (documentListeners[type] ||= []).push(fn); },
  getElementById: () => ({ textContent: '' }),
  exitFullscreen() { this.fullscreenElement = null; return Promise.resolve(); },
};
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { keyboard: { lock: (keys) => { locks.push(keys); return Promise.resolve(); }, unlock: () => { unlocks++; } } } });
const { createPage } = await import('../web/page.js');

// an element with the listeners page.js adds
const element = (extra = {}) => { const e = { listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; }, setAttribute() {}, ...extra }; return e; };

function fixture(options) {
  const frame = element({ classList: { contains: () => false }, requestFullscreen() { document.fullscreenElement = this; return Promise.resolve(); } });
  const el = {
    frame, full: element(), sound: element(), volume: element({ value: '80' }), forget: element(), restart: element(),
    canvas: { focus() {} }, overlay: { hidden: true }, overlayTitle: {}, overlayText: {},
  };
  const core = { el, prefs: { get: (name, dflt) => dflt, set() {} }, log() {}, toast() {}, setLabel() {}, running: false, askLeave: true, leaving: false };
  createPage(core, {}, options);
  return { el, click: async () => { el.full.listeners.click(); await new Promise((resolve) => setTimeout(resolve, 0)); } };
}

const tests = {
  'the fullscreen button locks Escape unless the game says otherwise': async () => {
    locks.length = 0;
    document.fullscreenElement = null;
    await fixture().click();
    assert.deepEqual(locks, [['Escape']]);
  },
  'the keys the game names are the ones locked': async () => {
    locks.length = 0;
    document.fullscreenElement = null;
    await fixture({ fullscreenKeys: ['Escape', 'KeyW', 'KeyT', 'KeyN'] }).click();
    assert.deepEqual(locks, [['Escape', 'KeyW', 'KeyT', 'KeyN']]);
  },
  'leaving fullscreen gives the keys back': () => {
    unlocks = 0;
    documentListeners.fullscreenchange = [];            // (the pages of the tests before this one are still listening)
    fixture();
    document.fullscreenElement = null;
    for (const fn of documentListeners.fullscreenchange) fn();
    assert.equal(unlocks, 1);
  },
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

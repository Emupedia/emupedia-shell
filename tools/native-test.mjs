// Checks web/native.js (the frame counter, and the bar's own keys kept from a game that reads the keyboard itself) with fakes, no browser.   node tools/native-test.mjs
import assert from 'node:assert/strict';

// the classes the module asks "is this one of them?" about, for fake targets
globalThis.Element = class Element {};
globalThis.HTMLInputElement = class HTMLInputElement extends Element {};
globalThis.HTMLSelectElement = class HTMLSelectElement extends Element {};
globalThis.HTMLTextAreaElement = class HTMLTextAreaElement extends Element {};
const { createNativeInput, createNativeVideo, inBar, keepBarEvents } = await import('../web/native.js');

// an element that is inside the given selectors' elements, or not
function element(insideBar = false, Kind = Element) {
  const e = new Kind();
  e.closest = (selector) => (insideBar && selector.includes('#bar') ? {} : null);
  return e;
}
const event = (target) => ({ target, stopped: 0, stopPropagation() { this.stopped++; } });

// the game's canvas, which createNativeInput also listens on
const gameCanvas = () => ({ ...listening(), focus() {}, ownerDocument: listening() });

// an element of the stage with a record of its listeners
function listening() {
  const listeners = {};
  return {
    listeners,
    addEventListener(type, fn, options) { (listeners[type] ||= []).push({ fn, options }); },
    fire(type, e = {}) { for (const { fn } of listeners[type] || []) fn(e); },
  };
}

const tests = {
  'a press on the game gives the keyboard to the game, whether or not the game cancels the mouse down': () => {
    const stage = listening(), canvas = listening(), doc = listening();
    let focused = 0;
    canvas.focus = () => { focused++; };
    canvas.ownerDocument = doc;
    createNativeInput({ el: { stage, canvas } }, { onGesture() {}, target: listening() });
    canvas.fire('pointerdown');
    assert.equal(focused, 1);
    doc.pointerLockElement = {};                                        // (another element has the lock)
    doc.fire('pointerlockchange');
    assert.equal(focused, 1);
    doc.pointerLockElement = canvas;                                    // the game has locked the pointer: the keyboard is its too
    doc.fire('pointerlockchange');
    assert.equal(focused, 2);
  },
  'a target in the bar, in its panel or in the minimal icon is the bar\'s': () => {
    assert.equal(inBar(event(element(true))), true);
    assert.equal(inBar(event(element(false))), false);
  },
  'a form field is the bar\'s wherever it is': () => {
    for (const Kind of [HTMLInputElement, HTMLSelectElement, HTMLTextAreaElement]) assert.equal(inBar(event(element(false, Kind))), true, Kind.name);
  },
  'a target that is not an element (the window, the document) is not the bar\'s': () => {
    assert.equal(inBar(event({})), false);
    assert.equal(inBar(event(null)), false);
  },
  'an event of the bar is stopped before it can bubble to the game, one of the canvas is not': () => {
    const inside = event(element(true)), outside = event(element(false));
    keepBarEvents(inside);
    keepBarEvents(outside);
    assert.equal(inside.stopped, 1);
    assert.equal(outside.stopped, 0);
  },
  'the keys and the button release are kept on the stage, in the bubble phase': () => {
    const stage = listening(), win = listening();
    createNativeInput({ el: { stage, canvas: gameCanvas() } }, { onGesture() {}, target: win });
    for (const type of ['keydown', 'keyup', 'keypress', 'mouseup']) {
      assert.equal(stage.listeners[type]?.length, 1, type);
      assert.ok(!stage.listeners[type][0].options, `${type} is in the bubble phase`);   // (the game listens in the bubble phase, on window: it must be stopped on its way there)
    }
    const e = event(element(true));
    stage.fire('keydown', e);
    assert.equal(e.stopped, 1);
  },
  'a key or a click is a gesture, whoever it is for: it is first on window and in the capture phase': () => {
    const stage = listening(), win = listening(), gestures = [];
    createNativeInput({ el: { stage, canvas: gameCanvas() } }, { onGesture: () => gestures.push('gesture'), target: win });
    assert.equal(win.listeners.keydown.length, 1);
    assert.equal(win.listeners.pointerdown.length, 1);
    assert.equal(win.listeners.keydown[0].options, true);
    win.fire('keydown');
    win.fire('pointerdown');
    assert.deepEqual(gestures, ['gesture', 'gesture']);
  },
};

// the frame counter: a fake animation frame that the test runs by hand
function counterFixture(kept = {}, options = {}, canvasExtras = {}) {
  const frames = [];
  globalThis.requestAnimationFrame = (fn) => { frames.push(fn); return frames.length; };
  globalThis.cancelAnimationFrame = (id) => { frames[id - 1] = null; };
  const changes = listening(), saved = {};
  const el = {
    frame: { dataset: {} }, canvas: { focused: 0, focus() { this.focused++; }, ...canvasExtras },
    fpsShow: Object.assign(changes, { value: '' }), stats: { textContent: '' }, fps: { textContent: '' },
  };
  const prefs = { get: (name, dflt) => kept[name] ?? dflt, set: (name, value) => { saved[name] = value; } };
  const core = { el, prefs };
  const video = createNativeVideo(core, options);
  // runs the frames queued so far at the time t; the callbacks queue the next ones
  const run = (t) => { const now = frames.splice(0); for (const fn of now) fn?.(t); };
  return { core, video, run, saved, el, changes };
}

Object.assign(tests, {
  'the counter says the frames of the last second, in the bar and over the picture': () => {
    const { video, run, el } = counterFixture();
    video.start();
    for (let k = 0; k <= 60; k++) run(k * 1000 / 60);          // 60 frames at 60 a second, after the first
    assert.equal(el.stats.textContent, '60 fps');
    assert.equal(el.fps.textContent, '60 fps');
  },
  'the counter follows a slower page': () => {
    const { video, run, el } = counterFixture();
    video.start();
    for (let k = 0; k <= 30; k++) run(k * 1000 / 30);          // 30 a second
    assert.equal(el.stats.textContent, '30 fps');
  },
  'with a frames source the counter says the frames that the game counted, not the ticks of the page': () => {
    let drawn = 0;
    const { video, run, el } = counterFixture({}, { frames: () => drawn });
    video.start();
    for (let t = 0; t <= 2100; t += 1000 / 144) { drawn = Math.floor(t * 60 / 1000); run(t); }       // the page ticks 144 times a second, the game draws 60
    assert.equal(el.stats.textContent, '60 fps');
    assert.equal(el.fps.textContent, '60 fps');
  },
  'a game whose frame count stands still shows 0 fps': () => {
    const { video, run, el } = counterFixture({}, { frames: () => 7 });
    video.start();
    for (let t = 0; t <= 2100; t += 1000 / 60) run(t);
    assert.equal(el.stats.textContent, '0 fps');
  },
  'with a frames source the canvas\'s getContext is left alone, and without one it is watched': () => {
    const getContext = () => null;
    assert.equal(counterFixture({}, { frames: () => 0 }, { getContext }).el.canvas.getContext, getContext);
    assert.notEqual(counterFixture({}, {}, { getContext }).el.canvas.getContext, getContext);
  },
  'stopping ends it': () => {
    const { video, run, el } = counterFixture();
    video.start();
    run(0);
    video.stop();
    for (let k = 1; k <= 120; k++) run(k * 1000 / 60);
    assert.equal(el.stats.textContent, '');
  },
  'the corner of the counter is what the page kept, or the bar': () => {
    assert.equal(counterFixture({ fpscorner: 'tr' }).el.frame.dataset.fps, 'tr');
    assert.equal(counterFixture({ fpscorner: 'sideways' }).el.frame.dataset.fps, 'bar');
    const { el } = counterFixture({ fpscorner: 'tr' });
    assert.equal(el.fpsShow.value, 'tr');
  },
  'a new choice of the corner is applied and kept, and the game gets the keyboard back': () => {
    const { el, saved, changes } = counterFixture();
    el.fpsShow.value = 'off';
    changes.fire('change');
    assert.equal(el.frame.dataset.fps, 'off');
    assert.equal(saved.fpscorner, 'off');
    assert.equal(el.canvas.focused, 1);
  },
  'attach and relayout are there and do nothing': () => {
    const { video } = counterFixture();
    assert.doesNotThrow(() => { video.attach({}); video.relayout(); });
  },
});

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

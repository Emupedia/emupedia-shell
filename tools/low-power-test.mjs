// Checks Performance mode of a game that draws its own canvas (web/canvas-video.js, web/slow-watch.js) with fakes, no browser: that it turns off what copies the game's picture on every frame
// (the screen effect, the Scaler, the Widescreen filler) and greys their rows with the reason, that what the player chose comes back when it is off, that it is kept, that a game with no screen
// effects has no row, and that the offer to turn it on (a toast after seconds of a slow page) never turns it on.   node tools/low-power-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindCanvasVideo, canvasVideoModel } from '../web/canvas-video.js';
import { createSlowWatch } from '../web/slow-watch.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const count = (text, part) => text.split(part).length - 1;

// a control of the settings model with its listeners, attributes and (for a select) the label that holds its help
function control(extra = {}) {
  const handlers = {}, attrs = {};
  const c = {
    handlers, attrs, value: '', disabled: false,
    addEventListener(type, fn) { (handlers[type] ||= []).push(fn); },
    setAttribute(name, value) { attrs[name] = String(value); },
    getAttribute(name) { return attrs[name] ?? null; },
    fire(type) { for (const fn of handlers[type] || []) fn({ target: c }); },
    click() { if (!c.disabled) c.fire('click'); },
    focus() {},
    ...extra,
  };
  return c;
}
const withLabel = (select, title) => { const label = { title }; select.label = label; select.closest = (selector) => (selector === 'label' ? label : null); return select; };

const EFFECT_HELP = 'Screen effects, which draw the picture one pixel of it at a time. The Brightness setting still applies.';
const SCALER_HELP = 'How a picture smaller than the window is enlarged to it, on the graphics card. While a screen effect is on it draws the picture instead.';
const WIDE_HELP = 'Fills the bars at the sides of the picture with a blurred copy of it.';

// the page's stage, as far as bindCanvasVideo looks at it, with the game's canvas, the display that bindCanvasVideo would load, and the animation frames that a test turns by hand
function stage({ store = new Map(), effect, wide, shape, scaler, picture = null, aspect = true, effects = true, row = true } = {}) {
  if (effect) store.set('effect', effect);
  if (wide) store.set('wide', '1');
  if (shape) store.set('aspect', shape);
  if (scaler) store.set('scaling', scaler);
  const prefs = { get: (name, dflt) => (store.has(name) ? store.get(name) : dflt), set: (name, value) => store.set(name, String(value)) };
  const toasts = [], frames = new Map();
  let nextFrame = 1, now = 0, loads = 0, streams = 0, stopped = 0;
  const win = { requestAnimationFrame(fn) { frames.set(nextFrame, fn); return nextFrame++; }, cancelAnimationFrame(id) { frames.delete(id); } };
  const doc = {
    hidden: false, defaultView: win, addEventListener() {},
    createElement: () => {
      const video = { className: '', setAttribute() {}, play: () => Promise.resolve(), pause() {}, remove() { frame.children = frame.children.filter((c) => c !== video); } };
      return video;
    },
  };
  const classes = new Set();
  const frame = {
    children: [], classes, clientWidth: 800, clientHeight: 600, ownerDocument: doc, style: { setProperty() {} },
    classList: { toggle(name, on) { if (on) classes.add(name); else classes.delete(name); }, add: (name) => classes.add(name), remove: (name) => classes.delete(name), contains: (name) => classes.has(name) },
    prepend(node) { frame.children.unshift(node); },
  };
  const el = {
    frame,
    canvas: { focus() {}, captureStream() { return { getTracks: () => [{ stop() { stopped++; } }] }; } },
    effect: effects ? withLabel(control({ value: 'off' }), EFFECT_HELP) : null,
    brightness: control({ value: '100' }),
    aspect: aspect ? control() : null,
    shape: aspect ? control({ value: 'fill' }) : null,
    wide: aspect ? control({ tip: { textContent: WIDE_HELP }, querySelector(selector) { return selector === '.tip-help' ? this.tip : null; } }) : null,
    performance: effects && row ? control({ title: 'x' }) : null,
    picturesize: picture ? control({ value: '1', options: [{ value: '1', textContent: '1x' }] }) : null,
    scaling: picture ? withLabel(control({ value: 'pixel' }), SCALER_HELP) : null,
  };
  const core = { el, prefs, toast: (text) => toasts.push(text), toggle(button, on) { button.setAttribute('aria-pressed', on); return on; }, setLabel() {} };
  const display = { calls: [], copies: 0, show(name) { this.calls.push(`show ${name}`); }, hide() { this.calls.push('hide'); }, pause() { this.calls.push('pause'); }, resume() { this.calls.push('resume'); }, cleanEdge() {} };
  const load = async () => { loads++; return { createDisplay: () => display }; };
  const bound = bindCanvasVideo(core, { aspect, effects, picture, load });
  return {
    store, toasts, el, frame, display, bound,
    get loads() { return loads; },
    get stopped() { return stopped; },
    get waiting() { return frames.size; },
    // turns the animation frames: `seconds` of them, `fps` a second, every callback that was asked for being called with the time of its frame
    run(seconds, fps) {
      for (let i = 0; i < seconds * fps; i++) {
        now += 1000 / fps;
        const due = [...frames.entries()];
        frames.clear();
        for (const [, fn] of due) fn(now);
      }
    },
    gap(ms) { now += ms; },
  };
}

const tests = {
  'it starts off: a saved effect and the filler are on, and the row says Off': async () => {
    const s = stage({ effect: 'crt', wide: true, shape: '16:10' });
    await tick();
    assert.deepEqual(s.display.calls, ['show crt']);
    assert.equal(s.frame.children.length, 1);
    assert.equal(s.el.performance.attrs['aria-pressed'], 'false');
    assert.equal(s.store.get('performance'), undefined);
    assert.equal(s.el.effect.disabled, false);
    assert.equal(s.el.wide.disabled, false);
  },

  'on, it hides an effect that is on and takes the filler away': async () => {
    const s = stage({ effect: 'crt', wide: true, shape: '16:10' });
    await tick();
    s.el.performance.click();
    await tick();
    assert.equal(s.display.calls.at(-1), 'hide');
    assert.equal(s.frame.children.length, 0, 'the video of the filler is gone');
    assert.equal(s.stopped, 1, 'and its capture of the canvas has stopped');
    assert.equal(s.frame.classes.has('wide'), false);
    assert.equal(s.el.performance.attrs['aria-pressed'], 'true');
    assert.equal(s.store.get('performance'), '1');
  },

  'on, it hides a scaler too, FSR 1 included, which would sharpen at 1x': async () => {
    const s = stage({ picture: { size() {} }, scaler: 'fsr' });
    await tick();
    assert.deepEqual(s.display.calls, ['show fsr']);
    s.el.performance.click();
    await tick();
    assert.equal(s.display.calls.at(-1), 'hide');
  },

  'on, the rows of the effect, the scaler and the filler are greyed, and say why': async () => {
    const s = stage({ effect: 'crt', wide: true, shape: '16:10', picture: { size() {} } });
    await tick();
    s.el.performance.click();
    await tick();
    for (const select of [s.el.effect, s.el.scaling]) {
      assert.equal(select.disabled, true);
      assert.match(select.label.title, /^Off while Performance mode is on/);
    }
    assert.equal(s.el.wide.disabled, true);
    assert.match(s.el.wide.tip.textContent, /^Off while Performance mode is on/);
    assert.equal(s.el.wide.attrs['aria-pressed'], 'false', 'the filler is not shown as on while it is off');
    // (the original help follows the reason, for the player who reads on)
    assert.ok(s.el.effect.label.title.endsWith(EFFECT_HELP));
  },

  'off again, what was chosen comes back: the effect, the scaler, the filler, their rows and their help': async () => {
    const s = stage({ effect: 'crt', wide: true, shape: '16:10', picture: { size() {} } });
    await tick();
    s.el.performance.click();
    await tick();
    s.el.performance.click();
    await tick();
    assert.deepEqual(s.display.calls, ['show crt', 'hide', 'show crt']);
    assert.equal(s.frame.children.length, 1, 'the filler is back');
    assert.equal(s.frame.classes.has('wide'), true);
    assert.equal(s.el.effect.value, 'crt');
    assert.equal(s.store.get('effect'), 'crt');
    assert.equal(s.store.get('wide'), '1');
    assert.equal(s.el.wide.attrs['aria-pressed'], 'true');
    assert.equal(s.el.effect.disabled, false);
    assert.equal(s.el.scaling.disabled, false);
    assert.equal(s.el.wide.disabled, false);
    assert.equal(s.el.effect.label.title, EFFECT_HELP);
    assert.equal(s.el.scaling.label.title, SCALER_HELP);
    assert.equal(s.el.wide.tip.textContent, WIDE_HELP);
    assert.equal(s.store.get('performance'), '0');
  },

  'the choice is kept: the page again has it on, loads no effect code, makes no filler, and the choices are still there': async () => {
    const store = new Map();
    const first = stage({ store, effect: 'crt', wide: true, shape: '16:10' });
    await tick();
    first.el.performance.click();
    await tick();
    const again = stage({ store });
    await tick();
    assert.equal(again.loads, 0, 'a saved effect is not downloaded while the mode is on');
    assert.equal(again.frame.children.length, 0);
    assert.equal(again.el.performance.attrs['aria-pressed'], 'true');
    assert.equal(again.el.effect.disabled, true);
    assert.equal(again.el.wide.disabled, true);
    assert.equal(again.el.effect.value, 'crt');
    assert.equal(store.get('effect'), 'crt');
    assert.equal(store.get('wide'), '1');
    again.el.performance.click();
    await tick();
    assert.deepEqual(again.display.calls, ['show crt']);
    assert.equal(again.frame.children.length, 1);
  },

  'Aspect ratio, Scale and Brightness go on working while it is on': async () => {
    const s = stage({ effect: 'crt', shape: '16:10', picture: { size() {} } });
    await tick();
    s.el.performance.click();
    await tick();
    s.el.shape.value = '16:9';
    s.el.shape.fire('change');
    assert.equal(s.store.get('aspect'), '16:9');
    s.el.brightness.value = '150';
    s.el.brightness.fire('input');
    assert.equal(s.store.get('brightness'), '150');
    assert.equal(s.frame.classes.has('bright'), true);
    s.el.picturesize.value = '2';
    s.el.picturesize.fire('change');
    assert.equal(s.store.get('picturesize'), '2');
    assert.equal(s.display.calls.at(-1), 'hide', 'and a smaller Scale does not bring the scaler back');
  },

  'a game with no screen effects has no row, and its saved effect is not loaded': async () => {
    assert.equal(count(canvasVideoModel({ effects: false }), 'id="b-performance"'), 0);
    assert.equal(count(canvasVideoModel({ picture: true, aspect: true, effects: false }), 'id="b-performance"'), 0);
    assert.equal(count(canvasVideoModel(), 'id="b-performance"'), 1);
    assert.equal(count(canvasVideoModel({ picture: true, aspect: true }), 'id="b-performance"'), 1);
    const s = stage({ effect: 'crt', effects: false });
    await tick();
    assert.equal(s.loads, 0);
    assert.equal(s.store.get('performance'), undefined);
  },

  'the button of the model is a toggle, off at the start, with a help that says what it turns off and that the choices come back': () => {
    const html = canvasVideoModel({ picture: true, aspect: true });
    const button = html.slice(html.indexOf('<button id="b-performance"'), html.indexOf('</button>', html.indexOf('<button id="b-performance"')));
    assert.match(button, /class="btn"/);
    assert.match(button, /aria-pressed="false"/);
    assert.match(button, />Performance mode$/);
    const title = /title="([^"]*)"/.exec(button)[1];
    for (const word of ['screen effects', 'Scaler', 'Widescreen filler', 'Aspect ratio', 'Scale', 'Brightness']) assert.ok(title.includes(word), word);
    assert.ok(/comes back when it is off/.test(title));
    // (a game that has no Scale, no Scaler and no filler says nothing of them)
    const plainTitle = /id="b-performance"[^>]*title="([^"]*)"/.exec(canvasVideoModel())[1];
    assert.ok(!/Scale|Aspect ratio|Widescreen/.test(plainTitle), plainTitle);
    assert.ok(plainTitle.includes('screen effects') && plainTitle.includes('Brightness'));
  },

  'the bar has a Performance mode row in Video, with an icon, and the Widescreen filler row can be greyed': () => {
    const bar = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'bar.js'), 'utf8');
    assert.ok(/toggleRow\(perf, 'Performance mode'\)/.test(bar), 'the row is built with toggleRow, as the other switches are');
    assert.ok(/'Performance mode': '[a-z]+'/.test(bar), 'the row has an icon');
    assert.ok(/label: 'Widescreen filler'[^\n]*disabled: wide\.disabled/.test(bar), 'the Widescreen filler row is greyed with its button');
  },

  // ---- the offer
  'the slow watch says so after five seconds below 30 a second, and not before': () => {
    const watch = createSlowWatch();
    let t = 0, said = null;
    for (let i = 0; i < 400 && said === null; i++) { t += 40; if (watch.note(t)) said = t; }      // 25 a second
    assert.ok(said !== null && said >= 5000 && said <= 6100, `said at ${said}`);
  },

  'a page that runs well, or is slow for a moment, is not told anything': () => {
    const fast = createSlowWatch();
    for (let t = 0; t < 30000; t += 1000 / 60) assert.equal(fast.note(t), false);
    const moment = createSlowWatch();
    let t = 0;
    for (let second = 0; second < 30; second++) {
      const gap = second % 4 === 3 ? 60 : 16.7;                                    // one slow second in four
      for (let i = 0; i < 1000 / gap; i++) { t += gap; assert.equal(moment.note(t), false); }
    }
  },

  'a stall (a hidden page) starts the count again, and a long run of 60 a second is never slow': () => {
    const watch = createSlowWatch();
    let t = 0;
    for (let i = 0; i < 100; i++) { t += 40; watch.note(t); }                       // 4 seconds at 25 a second
    t += 20000;                                                                      // the tab was hidden
    let said = false;
    for (let i = 0; i < 100; i++) { t += 40; said = watch.note(t) || said; }         // 4 more
    assert.equal(said, false);
    const smooth = createSlowWatch();
    for (let i = 0; i < 60 * 60; i++) assert.equal(smooth.note(i * (1000 / 60)), false);
  },

  'half of the best rate counts when it is also below 45: 40 a second after 144 is slow, 60 a second after 144 is not': () => {
    const watch = createSlowWatch();
    let t = 0, said = false;
    for (let i = 0; i < 144 * 3; i++) { t += 1000 / 144; watch.note(t); }
    for (let i = 0; i < 40 * 7; i++) { t += 25; said = watch.note(t) || said; }
    assert.equal(said, true);
    const fine = createSlowWatch();
    t = 0; said = false;
    for (let i = 0; i < 144 * 3; i++) { t += 1000 / 144; fine.note(t); }
    for (let i = 0; i < 60 * 12; i++) { t += 1000 / 60; said = fine.note(t) || said; }
    assert.equal(said, false);
  },

  'a slow page with an effect on is offered Performance mode once, and it is not turned on': async () => {
    const s = stage({ effect: 'crt' });
    await tick();
    s.bound.apply();
    assert.ok(s.waiting > 0, 'the page is watched while an effect is on');
    s.run(8, 20);
    assert.equal(s.toasts.length, 1);
    assert.match(s.toasts[0], /Performance mode/);
    assert.match(s.toasts[0], /Settings, Video/);
    assert.equal(s.store.get('performance'), undefined, 'it was not turned on');
    assert.equal(s.el.performance.attrs['aria-pressed'], 'false');
    assert.equal(s.display.calls.at(-1), 'show crt', 'the effect is still on');
    assert.equal(s.store.get('performancehint'), '1');
    assert.equal(s.waiting, 0, 'and the watching has stopped');
    s.run(8, 20);
    assert.equal(s.toasts.length, 1);
  },

  'the offer is made once for the browser: a page that has been offered it is not watched': async () => {
    const store = new Map([['performancehint', '1']]);
    const s = stage({ store, effect: 'crt' });
    await tick();
    s.bound.apply();
    assert.equal(s.waiting, 0);
    s.run(8, 20);
    assert.equal(s.toasts.length, 0);
  },

  'a page that runs well with an effect on is not offered it, and neither is one with nothing to turn off, or with the mode on': async () => {
    const good = stage({ effect: 'crt' });
    await tick();
    good.bound.apply();
    good.run(12, 60);
    assert.equal(good.toasts.length, 0);
    const plain = stage({});
    await tick();
    plain.bound.apply();
    assert.equal(plain.waiting, 0, 'with no effect, scaler or filler there is nothing to watch for');
    const on = stage({ effect: 'crt' });
    await tick();
    on.bound.apply();
    on.el.performance.click();
    await tick();
    assert.equal(on.waiting, 0, 'with the mode on there is nothing to offer');
    on.run(8, 20);
    assert.equal(on.toasts.length, 0);
  },

  'the watching is for the running game: it stops when the game ends and goes on when it runs again': async () => {
    const s = stage({ effect: 'crt' });
    await tick();
    s.bound.apply();
    assert.ok(s.waiting > 0);
    s.bound.stop();
    assert.equal(s.waiting, 0);
    s.bound.start();
    assert.ok(s.waiting > 0);
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

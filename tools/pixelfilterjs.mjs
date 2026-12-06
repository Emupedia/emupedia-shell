// Runs the filters of PixelFilterJS (https://github.com/daelsepara/PixelFilterJS, MIT) in Node, to compare them with EmuShell's scalers and effects.
//
//   import { loadPixelFilterJS } from './pixelfilterjs.mjs';
//   const pf = loadPixelFilterJS('<a checkout of PixelFilterJS>');
//   pf.filters            // [{ name, parameters: [2, 3], description }], the list its page shows
//   pf.run('xbr', rgba, w, h, 2)    // { data: Uint8Array (RGBA), width, height }
// `patch(name, text)` may change the text of a filter before it is run: to find out where a difference to another implementation comes from (the shaders-from-cg filters
// read the picture at the corner of every pixel of the result, x / SizeX; a patch to (x + 0.5) / SizeX reads it at the middle, as a shader does).
//
// A filter there is a class `Filter` with Apply(input, width, height, scale, threshold) which writes the picture to Common.ScaledImage (Common.js, which
// every filter needs); the only thing the page gives them besides is notify(), the call that reports progress.  They are run here the same way, each in a
// vm context of its own that holds Common.js and nothing else: no require, no process, no timers, no network.  (A vm is not a security boundary: run
// the tools with `node --permission --allow-fs-read=<folders>` to also take file writes and child processes away.)  `threshold` is the page's "Color
// Threshold" switch (on by default there): with it on, colours that are close count as equal; it is off here, so that the filters compare exactly like
// ours do.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

export function loadPixelFilterJS(dir, { patch } = {}) {
  const js = path.join(dir, 'js');
  const page = fs.readFileSync(path.join(js, 'PixelFilter.js'), 'utf8');
  const filters = [...page.matchAll(/\{ name: '([^']+)', parameters: \[([^\]]*)\], description: '((?:[^'\\]|\\.)*)' \}/g)]
    .map((m) => ({ name: m[1], parameters: m[2].split(',').map((x) => Number(x.trim())), description: m[3].replace(/\\'/g, "'") }));
  let commonSource = fs.readFileSync(path.join(js, 'Common.js'), 'utf8');
  if (patch) commonSource = patch('Common', commonSource);
  const scripts = new Map();
  const contexts = new Map();
  function contextFor(name) {
    if (!contexts.has(name)) {
      const ctx = vm.createContext({ notify() {}, Math, Array, Uint8Array, Uint8ClampedArray, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array, parseInt, parseFloat, Number, Object, String, Boolean, JSON, isNaN, isFinite, Infinity, NaN, console: { log() {}, warn() {}, error() {} } });
      vm.runInContext(commonSource, ctx, { filename: 'Common.js' });
      if (!scripts.has(name)) { let text = fs.readFileSync(path.join(js, 'filters', `${name}.js`), 'utf8'); if (patch) text = patch(name, text); scripts.set(name, new vm.Script(text, { filename: `${name}.js` })); }
      scripts.get(name).runInContext(ctx);
      contexts.set(name, ctx);
    }
    return contexts.get(name);
  }
  function run(name, rgba, width, height, scale, threshold = false) {
    const ctx = contextFor(name);
    ctx.__input = Uint8ClampedArray.from(rgba);
    ctx.__args = { width, height, scale, threshold };
    vm.runInContext('(() => { const f = new Filter(); f.Apply(__input, __args.width, __args.height, __args.scale, __args.threshold); __out = { data: Array.from(Common.ScaledImage), width: Common.SizeX, height: Common.SizeY }; })()', ctx);
    const r = ctx.__out;
    return { data: Uint8Array.from(r.data), width: r.width, height: r.height };
  }
  return { filters, run };
}

/** The pictures the tools compare on: [{ name, w, h, img: Uint32Array of 0xAABBGGRR (the bytes of RGBA, as a canvas holds them) }]: noise of few colours, blocky noise,
 * drawn lines, rectangles and discs, a gradient, and one with transparent parts: the pictures of scaler-test.mjs. */
export function testPictures(seedStart = 1, { big = false } = {}) {
  let seed = seedStart >>> 0;
  function rnd() { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; }
  const rgba = (r, g, b, a = 255) => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
  const palette = (n) => Array.from({ length: n }, () => rgba(rnd() * 256, rnd() * 256, rnd() * 256));
  function noise(w, h, colours, blocky) {
    const p = palette(colours), img = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let c;
      if (blocky && ((x | y) & 1)) c = img[(y & ~1) * w + (x & ~1)];
      else if (x > 0 && rnd() < 0.5) c = img[y * w + x - 1];
      else if (y > 0 && rnd() < 0.5) c = img[(y - 1) * w + x];
      else c = p[Math.floor(rnd() * colours)];
      if (rnd() < 0.08) c = p[Math.floor(rnd() * colours)];
      img[y * w + x] = c;
    }
    return img;
  }
  function drawn(w, h, transparent) {
    const p = palette(8), img = new Uint32Array(w * h);
    img.fill(transparent ? 0 : p[0]);
    const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < h) img[y * w + x] = c; };
    for (let k = 0; k < 14; k++) {
      const c = p[1 + Math.floor(rnd() * 7)], x0 = Math.floor(rnd() * w), y0 = Math.floor(rnd() * h);
      const kind = Math.floor(rnd() * 3);
      if (kind === 0) {
        const x1 = Math.floor(rnd() * w), y1 = Math.floor(rnd() * h), n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
        for (let i = 0; i <= n; i++) put(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), c);
      } else if (kind === 1) {
        const rw = 1 + Math.floor(rnd() * 12), rh = 1 + Math.floor(rnd() * 12);
        for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) put(x0 + x, y0 + y, c);
      } else {
        const r = 1 + Math.floor(rnd() * 7);
        for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) put(x0 + x, y0 + y, c);
      }
    }
    return img;
  }
  function gradient(w, h) {
    const img = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img[y * w + x] = rgba(x * 255 / w, y * 255 / h, (x + y) * 255 / (w + h));
    for (let i = 0; i < w * h; i++) if (rnd() < 0.03) img[i] = rgba(rnd() * 256, rnd() * 256, rnd() * 256);
    return img;
  }
  if (big) {                                              // the size of the game's picture, for the effects (which draw the screen)
    return [{ name: 'blocky 320x200', w: 320, h: 200, img: noise(320, 200, 6, true) }, { name: 'drawn 320x200', w: 320, h: 200, img: drawn(320, 200, false) }, { name: 'gradient 320x200', w: 320, h: 200, img: gradient(320, 200) }];
  }
  const pictures = [];
  for (const [w, h] of [[24, 16], [37, 29], [64, 40], [3, 3], [1, 5]]) pictures.push({ name: `noise ${w}x${h}`, w, h, img: noise(w, h, 4, false) });
  for (const [w, h] of [[40, 30], [64, 48]]) pictures.push({ name: `blocky ${w}x${h}`, w, h, img: noise(w, h, 5, true) });
  for (const [w, h] of [[64, 48], [96, 64]]) pictures.push({ name: `drawn ${w}x${h}`, w, h, img: drawn(w, h, false) });
  pictures.push({ name: 'gradient 48x32', w: 48, h: 32, img: gradient(48, 32) });
  pictures.push({ name: 'transparent 64x48', w: 64, h: 48, img: drawn(64, 48, true) });


  return pictures;
}

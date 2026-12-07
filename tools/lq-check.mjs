#!/usr/bin/env node
// Checks the tables of LQ2x, LQ3x and LQ4x (web/lq-table.js) in Node, without a graphics card, against the two references:
//   - AdvanceMAME's own C code (advance/blit/lq2x.c, lq3x.c, lq4x.c with their .dat files, tag v3.0 of github.com/amadvance/advancemame; GNU General Public License, version 2 or
//     later), built with Emscripten around tools/lq-ref.c: the 32-bit versions; the colour is RGB there (what happens to the alpha byte is not defined), so this is compared on RGB;
//   - PixelFilterJS's lqnx (Dael, MIT, a JavaScript port of the same code; every channel is compared there, alpha included), through tools/pixelfilterjs.mjs.
// A one-time check, made when the tables were ported: it needs the two references above (AdvanceMAME's sources and a checkout of PixelFilterJS), so it is not one of the
// tests that are run with every change.
// "table" is the evaluation of the table by plain JavaScript (the same steps as the shader: the case from the neighbours that differ, the test of the pixel, the expression).
//
//   node tools/lq-check.mjs [--advance=<folder with lq2x.c lq3x.c lq4x.c, their .dat and .h, interp.h>] [--pfjs=<a checkout of PixelFilterJS>] [--pixelfilterjs=<tools/pixelfilterjs.mjs>] [--seed=1]

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { emcc, env } from './emsdk.mjs';
import { LQ2X_TABLE, LQ3X_TABLE, LQ4X_TABLE, LQ_MIXES, LQ_TESTS } from '../web/lq-table.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => { const a = args.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : dflt; };
const advance = opt('advance', '../advancemame.git/advance/blit');
const pfjsDir = opt('pfjs', '../PixelFilterJS.git');
const pfModule = opt('pixelfilterjs', '../emupedia-shell.git/tools/pixelfilterjs.mjs');
const seed0 = Number(opt('seed', '1')) >>> 0;
const { loadPixelFilterJS, testPictures } = await import(pathToFileURL(pfModule).href);

// ---- the C original ----------------------------------------------------------------------------------------------------------------------------
const buildDir = path.join(root, 'build/lq-check');
fs.mkdirSync(buildDir, { recursive: true });
await new Promise((resolve, reject) => {
  const p = spawn(emcc, [
    'tools/lq-ref.c', path.join(advance, 'lq2x.c'), path.join(advance, 'lq3x.c'), path.join(advance, 'lq4x.c'), '-O2', '-w', '-Itools/lq-ref', `-I${advance}`,
    '-o', path.join(buildDir, 'lqref.js'),
    '-sMODULARIZE=1', '-sEXPORT_NAME=createLqRef', '-sENVIRONMENT=node', '-sALLOW_MEMORY_GROWTH=1', '-sEXPORTED_FUNCTIONS=_malloc,_free,_ref_lq', '-sEXPORTED_RUNTIME_METHODS=HEAPU8',
  ], { cwd: root, env, stdio: 'inherit' });
  p.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(`emcc failed (${c})`))));
});
const R = await createRequire(import.meta.url)(path.join(buildDir, 'lqref.js'))();
function cRef(n, src, w, h) {
  const pp = R._malloc(w * h * 4), dp = R._malloc(n * n * w * h * 4);
  new Uint32Array(R.HEAPU8.buffer, pp, w * h).set(src);
  R._ref_lq(n, pp, w, h, dp);
  const out = new Uint32Array(new Uint32Array(R.HEAPU8.buffer, dp, n * n * w * h));
  R._free(pp); R._free(dp);
  return out;
}

// ---- the table, evaluated in JavaScript --------------------------------------------------------------------------------------------------------------
const TABLES = { 2: LQ2X_TABLE, 3: LQ3X_TABLE, 4: LQ4X_TABLE };
const chan = (v, i) => (v >>> (8 * i)) & 255;
function tableScale(src, w, h, n) {
  const T = TABLES[n], out = new Uint32Array(n * n * w * h);
  const at = (x, y) => src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  const c = new Array(9);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let k = 0; k < 9; k++) c[k] = at(x + (k % 3) - 1, y + Math.floor(k / 3) - 1);
      let pat = 0;
      [0, 1, 2, 3, 5, 6, 7, 8].forEach((k, bit) => { if (c[k] !== c[4]) pat |= 1 << bit; });
      for (let sy = 0; sy < n; sy++) {
        for (let sx = 0; sx < n; sx++) {
          const row = sy * n + sx, o = (row * 256 + pat) * 4, test = T[((n * n + row) * 256 + pat) * 4];
          const [ta, tb] = LQ_TESTS[test];
          const d = c[ta] !== c[tb];
          const b0 = T[o + (d ? 0 : 2)], b1 = T[o + (d ? 1 : 3)];
          const kind = b0 & 15, ia = b0 >> 4, ib = b1 & 15, ic = b1 >> 4;
          let v;
          if (kind === 0) v = c[ia];
          else {
            const [w1, w2, w3, div] = LQ_MIXES[kind - 1];
            v = 0;
            for (let ch = 0; ch < 4; ch++) v |= (Math.floor((w1 * chan(c[ia], ch) + w2 * chan(c[ib], ch) + w3 * chan(c[ic], ch)) / div) & 255) << (8 * ch);
            v >>>= 0;
          }
          out[(y * n + sy) * (w * n) + x * n + sx] = v;
        }
      }
    }
  }
  return out;
}

// ---- the pictures ---------------------------------------------------------------------------------------------------------------------------------
let seed = seed0;
const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
const rgba = (r, g, b, a = 255) => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
const pictures = testPictures(seed0).map((p) => ({ name: p.name, w: p.w, h: p.h, img: p.img }));
// 3x3 tiles: the pixel in the middle of each is the one that matters; the other eight are the colour of the middle or one of a few others, so that every case (and every
// outcome of its tests) turns up many times.  Colours: a few at random, alpha random for some.
function tiles(count, colours, alpha) {
  const side = Math.ceil(Math.sqrt(count)), w = side * 3, h = side * 3, img = new Uint32Array(w * h);
  const palette = Array.from({ length: colours }, () => rgba(rnd() * 256, rnd() * 256, rnd() * 256, alpha ? Math.floor(rnd() * 256) : 255));
  let covered = new Set(), n = 0;
  for (let ty = 0; ty < side; ty++) {
    for (let tx = 0; tx < side; tx++) {
      const pat = n++ % 256, mid = palette[Math.floor(rnd() * colours)];
      img[(ty * 3 + 1) * w + tx * 3 + 1] = mid;
      let bit = 0;
      for (const k of [0, 1, 2, 3, 5, 6, 7, 8]) {
        let col = mid;
        if (pat & (1 << bit)) { do { col = palette[Math.floor(rnd() * colours)]; } while (col === mid); }
        img[(ty * 3 + Math.floor(k / 3)) * w + tx * 3 + (k % 3)] = col;
        bit++;
      }
      covered.add(pat);
    }
  }
  return { name: `tiles ${colours} colours${alpha ? ' with alpha' : ''} (${covered.size} cases)`, w, h, img };
}
pictures.push(tiles(256 * 12, 3, false), tiles(256 * 12, 5, false), tiles(256 * 12, 4, true));
// noise of few colours, to meet the cases at the edges and the odd arrangements
for (const [colours, w, h] of [[2, 40, 30], [3, 33, 21], [6, 50, 40]]) {
  const palette = Array.from({ length: colours }, () => rgba(rnd() * 256, rnd() * 256, rnd() * 256)), img = new Uint32Array(w * h);
  for (let i = 0; i < w * h; i++) img[i] = palette[Math.floor(rnd() * colours)];
  pictures.push({ name: `random ${colours} colours ${w}x${h}`, w, h, img });
}

// ---- compare ----------------------------------------------------------------------------------------------------------------------------------------
const pf = loadPixelFilterJS(pfjsDir);
const pfRun = (img, w, h, n) => new Uint32Array(pf.run('lqnx', new Uint8Array(img.buffer, img.byteOffset, img.byteLength), w, h, n, false).data.buffer);
const opaque = (img) => Uint32Array.from(img, (v) => (v | 0xff000000) >>> 0);
function diff(a, b, mask) {
  let d = 0, max = 0;
  for (let i = 0; i < a.length; i++) {
    if (((a[i] ^ b[i]) & mask) === 0) continue;
    d++;
    for (let ch = 0; ch < 4; ch++) if ((mask >>> (8 * ch)) & 255) max = Math.max(max, Math.abs(chan(a[i], ch) - chan(b[i], ch)));
  }
  return { d, max };
}
let bad = 0;
const line = (what, r, total) => { console.log(`    ${what.padEnd(22)} ${r.d === 0 ? 'identical' : `${r.d} of ${total} pixels differ, by up to ${r.max}`}`); if (r.d) bad++; };
for (const n of [2, 3, 4]) {
  console.log(`LQ${n}x`);
  for (const p of pictures) {
    const hasAlpha = p.img.some((v) => (v >>> 24) !== 255);
    const table = tableScale(p.img, p.w, p.h, n), pfs = pfRun(p.img, p.w, p.h, n), total = table.length;
    console.log(`  ${p.name} ${p.w}x${p.h}${hasAlpha ? ' (has alpha)' : ''}`);
    line('table vs PixelFilterJS', diff(table, pfs, 0xffffffff), total);
    if (!hasAlpha) {
      const c = cRef(n, p.img, p.w, p.h);
      line('table vs AdvanceMAME C', diff(table, c, 0x00ffffff), total);
      line('PixelFilterJS vs C', diff(pfs, c, 0x00ffffff), total);
    } else {
      const c = cRef(n, opaque(p.img), p.w, p.h), tableOpaque = tableScale(opaque(p.img), p.w, p.h, n);
      line('opaque: table vs C', diff(tableOpaque, c, 0x00ffffff), total);
    }
  }
}
console.log(bad ? `${bad} comparisons differ` : 'all identical');

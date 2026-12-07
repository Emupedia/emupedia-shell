#!/usr/bin/env node
// Compares EmuShell's C scalers (native/scalers) with the filters of PixelFilterJS (github.com/daelsepara/PixelFilterJS, MIT) that do the same job: the
// same pictures go through both and every output pixel is compared.  For each pair it says on how many pictures the two are identical and, where not,
// how far apart they are.  Builds scalers.c for Node, like scaler-test.mjs.
//
// This is a one-time check, made when the scalers were ported from PixelFilterJS, and a report (it always exits 0): it is not one of the tests that are run
// with every change, because it needs a checkout of PixelFilterJS (git clone https://github.com/daelsepara/PixelFilterJS.git) and a C toolchain.  Run it
// again when a scaler is ported or changed on purpose.
//
//   node tools/pixelfilterjs-test.mjs [--pixelfilterjs=<a checkout of PixelFilterJS>] [--seed=1] [--verbose]
//
// The filters of PixelFilterJS are run by pixelfilterjs.mjs, in a vm that holds Common.js and nothing else (no require, no process, no timers, no network).
// The shaders of the GPU renderers are compared with them in the page (tools/scaler-gpu-check.js: __pfjsCheck for the scalers, __pfjsEffectCheck for the effects,
// __libretroCheck and the effect check's `libretro` cases for libretro's own shaders), with the same pictures (testPictures in pixelfilterjs.mjs).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { emcc, env } from './emsdk.mjs';
import { loadPixelFilterJS, testPictures } from './pixelfilterjs.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => { const a = args.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : dflt; };
const pfDir = opt('pixelfilterjs', '../PixelFilterJS.git');
if (!fs.existsSync(path.join(pfDir, 'js', 'PixelFilter.js'))) {
  console.error(`This one-time check needs a checkout of PixelFilterJS (git clone https://github.com/daelsepara/PixelFilterJS.git ${pfDir}), or --pixelfilterjs=<its folder>.`);
  process.exit(2);
}
const verbose = args.includes('--verbose');
let seed = Number(opt('seed', '1')) >>> 0;
const buildDir = path.join(root, 'build/scaler-test');
fs.mkdirSync(buildDir, { recursive: true });

await new Promise((resolve, reject) => {
  const p = spawn(emcc, [
    'native/scalers/scalers.c', 'native/scalers/depixel.c', '-O2', '-Inative/scalers', '-o', path.join(buildDir, 'scalers.js'),
    '-sMODULARIZE=1', '-sEXPORT_NAME=createScalers', '-sENVIRONMENT=node', '-sALLOW_MEMORY_GROWTH=1',
    '-sEXPORTED_FUNCTIONS=_malloc,_free,_sc_scale,_sc_depixel,_wasm_scale_input,_wasm_scale_run,_wasm_scale_factor', '-sEXPORTED_RUNTIME_METHODS=HEAPU8',
  ], { cwd: root, env, stdio: 'inherit' });
  p.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(`emcc failed (${c})`))));
});
const S = await createRequire(import.meta.url)(path.join(buildDir, 'scalers.js'))();
const pf = loadPixelFilterJS(pfDir);

const ALGOS = { epx: 1, mmpx: 2, xbr: 3, xbra: 4, hq2x: 5, bilinear: 6, ubilinear: 7, eagle: 8, sai2x: 9, supersai: 10, supereagle: 11, cleanedge: 14, hq3x: 15, hq4x: 16, scale3x: 22 };
const FACTOR = { hq3x: 3, hq4x: 4, scale3x: 3 };
const fac = (algo) => FACTOR[algo] || 2;
const MAXW = 320, MAXH = 200;
const srcPtr = S._malloc(MAXW * MAXH * 4);
const dstPtr = S._malloc(16 * MAXW * MAXH * 4);
function ours(algo, src, w, h) {                                    // src: Uint32Array of 0xAABBGGRR, the way the canvas holds RGBA bytes
  const n = fac(algo) * fac(algo) * w * h;
  new Uint32Array(S.HEAPU8.buffer, srcPtr, w * h).set(src);
  S._sc_scale(ALGOS[algo], srcPtr, w, h, dstPtr);
  return new Uint32Array(new Uint32Array(S.HEAPU8.buffer, dstPtr, n));
}

const pictures = testPictures(seed);

// ---- the pairs: ours, theirs, the size of its output ----
const PAIRS = [
  ['epx', 'epx', 2], ['scale3x', 'epx', 3], ['eagle', 'eagle', 2], ['sai2x', '2xsai', 2], ['supersai', 'supersai', 2], ['supereagle', 'supereagle', 2],
  ['hq2x', 'hqnx', 2], ['hq2x', 'hqnx', 2, true], ['hq2x', 'hqnxsmart', 2], ['hq2x', 'hqnxsmart', 2, true], ['hq3x', 'hqnx', 3], ['hq3x', 'hqnx', 3, true], ['hq4x', 'hqnx', 4], ['hq4x', 'hqnx', 4, true], ['xbr', 'xbr', 2], ['xbr', 'xbr', 2, true], ['xbra', 'xbr', 2], ['xbra', 'xbr', 2, true], ['bilinear', 'bilinear+', 2], ['ubilinear', 'bilinear+', 2], ['bilinear', 'bilinear++', 2],
];
const bytesOf = (u32) => new Uint8Array(u32.buffer, u32.byteOffset, u32.byteLength);
const chan = (a, b, i) => Math.abs(a[i] - b[i]);
for (const [o, t, scale, threshold = false] of PAIRS) {
  let same = 0, total = 0, worst = 0, sum = 0, count = 0, differing = 0, pixels = 0, firstBad = '';
  for (const pic of pictures) {
    if (o === 'xbr' && pic.name.startsWith('transparent')) { /* both handle alpha in their own way: compared too */ }
    let mine, theirs;
    try { mine = bytesOf(ours(o, pic.img, pic.w, pic.h)); theirs = pf.run(t, bytesOf(pic.img), pic.w, pic.h, scale, threshold); } catch (e) { console.log(`${o} vs ${t}: ${pic.name}: ${e.message}`); continue; }
    total++;
    if (theirs.width !== pic.w * scale || theirs.height !== pic.h * scale) { console.log(`${o} vs ${t}: ${pic.name}: size ${theirs.width}x${theirs.height}`); continue; }
    let bad = 0;
    for (let p = 0; p < mine.length; p += 4) {
      let d = 0;
      for (let c = 0; c < 4; c++) d = Math.max(d, chan(mine, theirs.data, p + c));
      pixels++;
      if (d) { bad++; differing++; worst = Math.max(worst, d); sum += d; count++; if (!firstBad) firstBad = `${pic.name} at ${(p / 4) % theirs.width},${Math.floor(p / 4 / theirs.width)}: ours ${[...mine.slice(p, p + 4)]} theirs ${[...theirs.data.slice(p, p + 4)]}`; }
    }
    if (!bad) same++;
    else if (verbose) console.log(`  ${o} vs ${t}@${scale}: ${pic.name}: ${bad} of ${mine.length / 4} pixels differ`);
  }
  console.log(`${o.padEnd(11)} vs ${(t + '@' + scale + (threshold ? ' thr' : '')).padEnd(18)} identical on ${same} of ${total} pictures${differing ? `; ${differing} of ${pixels} pixels differ (largest channel difference ${worst}, mean ${(sum / count).toFixed(1)}); first: ${firstBad}` : ''}`);
}

// ---- the four filters that only repeat pixels (nearest, magnify, bresenham, resizedda): are they EmuShell's Pixelated (every pixel K x K)? ----
const repeated = (src, w, h, K) => {
  const out = new Uint32Array(w * K * h * K);
  for (let y = 0; y < h * K; y++) for (let x = 0; x < w * K; x++) out[y * w * K + x] = src[Math.floor(y / K) * w + Math.floor(x / K)];
  return out;
};
for (const name of ['nearest', 'magnify', 'bresenham', 'resizedda']) {
  const per = [];
  for (const K of [2, 3, 4, 5]) {
    let same = 0, total = 0;
    for (const pic of pictures.filter((p) => p.w > 3 && p.h > 3)) {
      let r;
      try { r = pf.run(name, bytesOf(pic.img), pic.w, pic.h, K, false); } catch (e) { continue; }
      total++;
      if (r.width !== pic.w * K || r.height !== pic.h * K) continue;
      const mine = bytesOf(repeated(pic.img, pic.w, pic.h, K));
      let bad = 0;
      for (let i = 0; i < mine.length; i++) if (mine[i] !== r.data[i]) { bad++; break; }
      if (!bad) same++;
    }
    per.push(`${K}x: ${same}/${total}`);
  }
  console.log(`${name.padEnd(11)} vs Pixelated (every pixel K x K): identical on ${per.join(', ')} pictures`);
}

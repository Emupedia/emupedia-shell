#!/usr/bin/env node
// Builds the module of the page's depixelizing worker: native/scalers/depixel.c on its own, as one JavaScript file
// (the wasm is inside it), for web/depixel-worker.js to load.
//
//   node tools/build-depixel.mjs [--out=<folder>]
//
// Output: depixel.js in <folder> (build/depixel by default).  The game's site has to serve it next to the shell's depixel-worker.js (shell/depixel.js).
// The page works without it: the Depixelizing choices of the Scaling dropdown then run on the page's own thread, which is slow
// enough to slow the game down (see README.md).

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emcc, env } from './emsdk.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv.slice(2).find((a) => a.startsWith('--out='));
const outDir = out ? path.resolve(out.slice(6)) : path.join(root, 'build/depixel');
fs.mkdirSync(outDir, { recursive: true });
const outJs = path.join(outDir, 'depixel.js');

const flags = [
  'native/scalers/depixel.c', '-O2', '-Inative/scalers', '-o', outJs,
  '-sENVIRONMENT=worker',
  '-sMODULARIZE=1', '-sEXPORT_NAME=createDepixel',
  '-sSINGLE_FILE=1',                              // one file to serve and to cache: no second request, no path for the .wasm to find
  '-sFILESYSTEM=0',
  '-sALLOW_MEMORY_GROWTH=1',
  '-sSTACK_SIZE=1048576',
  '-sEXPORTED_FUNCTIONS=_malloc,_free,_sc_depixel,_sc_depixel_graph,_sc_depixel_sim,_sc_depixel_pos,_sc_depixel_flags,_sc_depixel_nb,_sc_depixel_count',
  '-sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP32,HEAPF32',
];

const r = await new Promise((resolve) => {
  const p = spawn(emcc, flags, { cwd: root, env });
  let out = '';
  p.stdout.on('data', (d) => (out += d));
  p.stderr.on('data', (d) => (out += d));
  p.on('error', (e) => resolve({ code: -1, out: String(e) }));
  p.on('close', (code) => resolve({ code, out }));
});
if (r.code !== 0) {
  console.error(`FAILED\n${r.out.split('\n').slice(0, 60).join('\n')}`);
  process.exit(1);
}
if (r.out.trim()) console.log(r.out.trim());
console.log(`built ${path.relative(root, outJs)}  (${(fs.statSync(outJs).size / 1024).toFixed(0)} KiB)`);

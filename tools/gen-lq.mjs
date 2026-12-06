#!/usr/bin/env node
// Writes web/lq-table.js: the 256 cases of LQ2x, LQ3x and LQ4x as tables of bytes that the GPU versions of the scalers (web/scaler-lq.js) look up, taken from
// AdvanceMAME's own case files lq2x.dat, lq3x.dat and lq4x.dat (advance/blit/ of https://github.com/amadvance/advancemame, tag v3.0, the last release that has
// them; Copyright (C) 2003, 2004, 2008 Andrea Mazzoleni; GNU General Public License, version 2 or later; derived from the hq effect of Maxim Stepin).
//
//   node tools/gen-lq.mjs [folder with lq2x.dat, lq3x.dat, lq4x.dat]
//
// The cases are the body of a switch (mask) of the C code (lq2x.c includes lq2x.dat; mask is the 8 bits "this neighbour is not the pixel": c0 c1 c2 c3 c5 c6 c7 c8 from
// bit 0 to 7), made of statements of three forms, one for each pixel of the n x n result of a source pixel (n = 2, 3, 4):
//   P(x, y) = I1(a);                    the pixel c[a] as it is (c[4] is the pixel itself, c0 c1 c2 / c3 c4 c5 / c6 c7 c8 the nine around it)
//   P(x, y) = I2(i0, i1, a, b);         the mix (i0 c[a] + i1 c[b]) / (i0 + i1), every channel rounded down
//   P(x, y) = I3(i0, i1, i2, a, b, c);  the mix (i0 c[a] + i1 c[b] + i2 c[c]) / (i0 + i1 + i2)
// and `if (MUR) { statements } else { statements }`: the same, one or the other, by whether two neighbours differ (MUR: c1 != c5, MDR: c5 != c7, MDL: c7 != c3,
// MUL: c3 != c1).  This is the structure of hq2x, hq3x and hq4x (tools/gen-hqx.mjs), so the table has the same layout, which web/gl-renderer.js and web/gpu-renderer.js
// upload as a texture of 256 columns (the case) and 2 n^2 rows of 4 bytes:
//   rows 0 .. n^2-1 are the output pixels in raster order (row y * n + x), bytes A0 A1 B0 B1, where A is the expression for a true test and B for a false one; an
//   expression is two bytes: byte 0 = kind | a << 4, byte 1 = b | c << 4 (kinds: 0 c[a], then the numbers of LQ_MIXES; a mix of two pixels has c = b);
//   rows n^2 .. 2 n^2-1 are the same pixels again: byte 0 = which test (an index into LQ_TESTS), 0 when the pixel has none (A and B are the same then).
// The result is committed; run this only to regenerate it.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.argv[2] || '../advancemame.git/advance/blit';

// the mixes of the .dat files: [weights of the three colours, the sum they are divided by]; kind = index + 1 (a mix of two has a weight of 0 for the third)
const LQ_MIXES = [[3, 1, 0, 4], [1, 1, 0, 2], [5, 3, 0, 8], [7, 1, 0, 8], [2, 1, 1, 4], [3, 3, 2, 8], [6, 1, 1, 8], [7, 7, 2, 16], [14, 1, 1, 16]];
// the tests: the pair of pixels (counted from 0) that MUR, MDR, MDL and MUL compare, in this order (the number of a test in the table)
const LQ_TESTS = [[1, 5], [5, 7], [7, 3], [3, 1]];
const TEST_OF = { MUR: 0, MDR: 1, MDL: 2, MUL: 3 };

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
function matching(s, open) {                                 // the index of the brace that closes the one at s[open]
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return i;
  }
  throw new Error('unbalanced braces');
}

function mixKind(weights, div) {
  const i = LQ_MIXES.findIndex((m) => m[0] === weights[0] && m[1] === weights[1] && m[2] === weights[2] && m[3] === div);
  if (i < 0) throw new Error(`a mix ${weights.join(':')} / ${div} that is not in LQ_MIXES`);
  return i + 1;
}
function expression(rhs) {                                   // "I3(2, 1, 1, 0, 1, 3)" -> { kind, a, b, c }
  let m = /^I1\((\d)\)$/.exec(rhs);
  if (m) return { kind: 0, a: +m[1], b: 0, c: 0 };
  m = /^I2\((\d+),\s*(\d+),\s*(\d),\s*(\d)\)$/.exec(rhs);
  if (m) return { kind: mixKind([+m[1], +m[2], 0], +m[1] + +m[2]), a: +m[3], b: +m[4], c: +m[4] };
  m = /^I3\((\d+),\s*(\d+),\s*(\d+),\s*(\d),\s*(\d),\s*(\d)\)$/.exec(rhs);
  if (m) return { kind: mixKind([+m[1], +m[2], +m[3]], +m[1] + +m[2] + +m[3]), a: +m[4], b: +m[5], c: +m[6] };
  throw new Error(`expression ${rhs}`);
}

// the statements of a block -> Map "x,y" -> { a, b, test }
function parseBlock(body, label) {
  const outs = new Map();
  let rest = body.trim();
  const set = (key, entry) => { if (outs.has(key)) throw new Error(`${label}: output ${key} twice`); outs.set(key, entry); };
  while (rest) {
    let m = /^if\s*\((MUR|MDR|MDL|MUL)\)\s*\{/.exec(rest);
    if (m) {
      const t1 = rest.indexOf('{', m.index);
      const c1 = matching(rest, t1);
      const after = rest.slice(c1 + 1).trimStart();
      if (!/^else\s*\{/.test(after)) throw new Error(`${label}: if without else`);
      const e1 = rest.length - after.length + after.indexOf('{');
      const c2 = matching(rest, e1);
      const thens = parseBlock(rest.slice(t1 + 1, c1), label);
      const elses = parseBlock(rest.slice(e1 + 1, c2), label);
      if (thens.size !== elses.size) throw new Error(`${label}: the two branches make different pixels`);
      for (const [key, t] of thens) {
        const e = elses.get(key);
        if (!e || t.test !== null || e.test !== null) throw new Error(`${label}: output ${key} in one branch only or nested`);
        set(key, { a: t.a, b: e.a, test: TEST_OF[m[1]] });
      }
      rest = rest.slice(c2 + 1).trimStart();
      continue;
    }
    m = /^P\((\d),\s*(\d)\)\s*=\s*([^;]+);/.exec(rest);
    if (!m) throw new Error(`${label}: cannot read ${rest.slice(0, 50)}`);
    const e = expression(m[3].trim());
    set(`${m[1]},${m[2]}`, { a: e, b: e, test: null });
    rest = rest.slice(m[0].length).trimStart();
  }
  return outs;
}

function cases(file, n) {
  let body = stripComments(fs.readFileSync(path.join(dir, file), 'utf8')).trim();
  const found = [];                                          // [{ labels, outs }]
  while (body.trim()) {
    const m = /^\s*((?:case\s+\d+\s*:\s*)+)\{/.exec(body);
    if (!m) throw new Error(`${file}: unexpected ${body.trim().slice(0, 60)}`);
    const labels = [...m[1].matchAll(/case\s+(\d+)/g)].map((x) => +x[1]);
    const o = body.indexOf('{', m.index);
    const c = matching(body, o);
    if (!/^\s*break;/.test(body.slice(c + 1))) throw new Error(`${file} case ${labels[0]}: no break`);
    const outs = parseBlock(body.slice(o + 1, c), `${file} case ${labels[0]}`);
    if (outs.size !== n * n) throw new Error(`${file} case ${labels[0]}: ${outs.size} outputs`);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!outs.has(`${x},${y}`)) throw new Error(`${file} case ${labels[0]}: no pixel ${x},${y}`);
    found.push({ labels, outs });
    body = body.slice(c + 1).replace(/^\s*break;/, '');
  }
  const seen = new Set();
  for (const f of found) for (const l of f.labels) { if (seen.has(l)) throw new Error(`${file}: case ${l} twice`); seen.add(l); }
  if (seen.size !== 256) throw new Error(`${file}: ${seen.size} of 256 cases`);
  return found;
}

const tables = {};
for (const n of [2, 3, 4]) {
  const found = cases(`lq${n}x.dat`, n);
  const table = new Uint8Array(2 * n * n * 256 * 4);
  let tests = 0;
  for (const { labels, outs } of found) {
    for (const pat of labels) {
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const o = outs.get(`${x},${y}`), row = y * n + x;
          const pack = (e) => [e.kind | (e.a << 4), e.b | (e.c << 4)];
          table.set([...pack(o.a), ...pack(o.b)], (row * 256 + pat) * 4);
          table[((n * n + row) * 256 + pat) * 4] = o.test === null ? 0 : o.test;
          if (o.test !== null) tests++;
        }
      }
    }
  }
  console.log(`lq${n}x: ${found.length} case groups of 256 patterns, ${tests} pixels with a test`);
  tables[n] = table;
}

const b64 = (t) => Buffer.from(t).toString('base64').match(/.{1,120}/g).map((l) => `  '${l}'`).join(' +\n');
const out = `// Generated by tools/gen-lq.mjs from AdvanceMAME's lq2x.dat, lq3x.dat and lq4x.dat (advance/blit/, tag v3.0 of github.com/amadvance/advancemame; Copyright (C) 2003, 2004,
// 2008 Andrea Mazzoleni; GNU General Public License, version 2 or later; the effect is derived from the hq effect of Maxim Stepin).  The 256 cases of LQ2x, LQ3x and LQ4x as
// 8, 18 and 32 rows of 256 columns x 4 bytes (the layout is described in the generator, the same as that of hq2x, hq3x and hq4x), the mixes the kinds of expression stand for
// (LQ_MIXES: the weights of the three colours and what they are divided by) and the pairs of pixels (counted from 0) that the tests compare (LQ_TESTS: MUR, MDR, MDL, MUL).
const B2 =
${b64(tables[2])};
const B3 =
${b64(tables[3])};
const B4 =
${b64(tables[4])};
const bytesOf = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const LQ2X_TABLE = bytesOf(B2);
export const LQ3X_TABLE = bytesOf(B3);
export const LQ4X_TABLE = bytesOf(B4);
export const LQ_MIXES = ${JSON.stringify(LQ_MIXES)};
export const LQ_TESTS = ${JSON.stringify(LQ_TESTS)};
/** [name, rows, table] of the three, the way the renderers upload them next to those of hq2x, hq3x and hq4x. */
export const LQ_TABLES = [['lq2x', 8, LQ2X_TABLE], ['lq3x', 18, LQ3X_TABLE], ['lq4x', 32, LQ4X_TABLE]];
`;
fs.writeFileSync(path.join(root, 'web/lq-table.js'), out);
console.log(`wrote web/lq-table.js (${tables[2].length} + ${tables[3].length} + ${tables[4].length} bytes)`);

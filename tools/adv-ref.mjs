// Builds, with Emscripten, the reference code for the scalers of web/scaler-adv.js from the code they come from, and gives back JavaScript functions that run it:
//   import { loadAdvRefs } from './adv-ref.mjs';
//   const R = await loadAdvRefs();
//   R.scalek(2, pixels, w, h)       // AdvanceMAME's Scale2k (n = 2), Scale3k (3) or Scale4k (4): Uint32Array of w*h pixels 0xAABBGGRR in, n*w x n*h out
//   R.advinterp(2, pixels, w, h)    // DOSBox's AdvInterp2x (n = 2) or AdvInterp3x (3)
// Sources (read only, never run; only what is built from them is): ADVMAME_BLIT, the advance/blit folder of a checkout of https://github.com/amadvance/advancemame
// (scale2k.c, scale3k.c, scale4k.c and the headers they include), and DOSBOX_GUI, the src/gui folder of DOSBox's source (render_templates.h, render_scalers.cpp).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { emcc, env } from './emsdk.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// the advance/blit folder of a checkout of AdvanceMAME (https://github.com/amadvance/advancemame, commit 73f7f59071 or later: scale2k.c, scale3k.c, scale4k.c and their headers, interp.h)
const ADVMAME_BLIT = process.env.ADVMAME_BLIT;
if (!ADVMAME_BLIT) throw new Error('set ADVMAME_BLIT to the advance/blit folder of a checkout of AdvanceMAME');
const DOSBOX_GUI = process.env.DOSBOX_GUI || '../dosbox-wasm.git/vendor/dosbox/src/gui';

const build = (args) => new Promise((resolve, reject) => {
  const p = spawn(emcc, args, { cwd: root, env, stdio: 'inherit' });
  p.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(`emcc failed (${c})`))));
});

// the text of the macro `#define SCALERFUNC` that follows `#define SCALERNAME <name>` in render_templates.h, as a macro of another name, and nothing else changed
function scalerFunc(text, name, as) {
  const at = text.search(new RegExp('#define\\s+SCALERNAME\\s+' + name + '\\b'));
  const from = text.indexOf('#define SCALERFUNC', at);
  const lines = text.slice(from).split('\n');
  const out = [];
  for (const line of lines) { out.push(line); if (!line.trimEnd().endsWith(String.fromCharCode(92))) break; }   // (a macro goes on while the line ends in a backslash)
  return out.join('\n').replace('#define SCALERFUNC', `#define ${as}`) + '\n';
}

export async function loadAdvRefs() {
  const dir = path.join(root, 'build/adv-ref');
  fs.mkdirSync(dir, { recursive: true });
  const common = ['-O2', '-w', '-sMODULARIZE=1', '-sENVIRONMENT=node', '-sALLOW_MEMORY_GROWTH=1', '-sEXPORTED_RUNTIME_METHODS=HEAPU8'];
  await build(['tools/scalek-ref.c', ...['scale2k', 'scale3k', 'scale4k'].map((n) => path.join(ADVMAME_BLIT, `${n}.c`)), `-I${ADVMAME_BLIT}`, '-Itools/advmame-stub', '-o', path.join(dir, 'scalek.js'),
    ...common, '-sEXPORT_NAME=createScalek', '-sEXPORTED_FUNCTIONS=_malloc,_free,_ref_scalek']);
  const templates = fs.readFileSync(path.join(DOSBOX_GUI, 'render_templates.h'), 'utf8');
  const scalers = fs.readFileSync(path.join(DOSBOX_GUI, 'render_scalers.cpp'), 'utf8');
  const w2start = scalers.indexOf('#define interp_w2(P0,P1,W0,W1)');
  if (w2start < 0) throw new Error('interp_w2 not found in render_scalers.cpp');
  const w2 = [scalers.slice(w2start).split('\n').slice(0, 3).join('\n')];                    // its three lines
  fs.writeFileSync(path.join(dir, 'advinterp-gen.h'), `/* cut out of DOSBox's src/gui/render_scalers.cpp and render_templates.h by tools/adv-ref.mjs, unchanged */\n${w2[0]}\n${scalerFunc(templates, 'AdvInterp2x', 'ADVINTERP2X_FUNC')}\n${scalerFunc(templates, 'AdvInterp3x', 'ADVINTERP3X_FUNC')}`);
  await build(['tools/advinterp-ref.c', `-DADVINTERP_GEN="${path.join(dir, 'advinterp-gen.h').split(path.sep).join('/')}"`, '-o', path.join(dir, 'advinterp.js'), ...common, '-sEXPORT_NAME=createAdvInterp', '-sEXPORTED_FUNCTIONS=_malloc,_free,_ref_advinterp']);
  const req = createRequire(import.meta.url);
  const K = await req(path.join(dir, 'scalek.js'))();
  const A = await req(path.join(dir, 'advinterp.js'))();
  return {
    scalek(n, src, w, h) {
      const sp = K._malloc(w * h * 4), dp = K._malloc(n * n * w * h * 4);
      new Uint32Array(K.HEAPU8.buffer, sp, w * h).set(src);
      K._ref_scalek(n, sp, w, h, dp);
      const out = new Uint32Array(new Uint32Array(K.HEAPU8.buffer, dp, n * n * w * h));
      K._free(sp); K._free(dp);
      return out;
    },
    advinterp(n, src, w, h) {
      const stride = w + 2, pad = new Uint32Array(stride * (h + 2));
      for (let y = -1; y < h + 1; y++) for (let x = -1; x < w + 1; x++) pad[(y + 1) * stride + x + 1] = src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
      const pp = A._malloc(pad.length * 4), dp = A._malloc(n * n * w * h * 4);
      new Uint32Array(A.HEAPU8.buffer, pp, pad.length).set(pad);
      A._ref_advinterp(n, pp, stride, w, h, dp);
      const out = new Uint32Array(new Uint32Array(A.HEAPU8.buffer, dp, n * n * w * h));
      A._free(pp); A._free(dp);
      return out;
    },
  };
}

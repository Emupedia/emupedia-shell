// Checks the GPU versions of the pixel-art scalers (web/scaler-shaders.js, run by the WebGL, WebGL2 and WebGPU renderers) against the
// C versions in the game's module (native/scalers/scalers.c, which scaler-test.mjs has compared with the JavaScript they come from).
//
// It runs in the page, with the game running (the C scalers live in the game's module and the pictures include frames of the game itself).
// Load it into the page (Playwright: page.addScriptTag({ path }), or paste it into the console) and call
//
//   await window.__gpuCheck('webgl2')                         // or 'webgl', 'webgpu'; all scalers
//   await window.__gpuCheck('webgl', { names: ['epx'] })
//   await window.__gpuCheck('webgl2', { names: ['cleanedge'], originalGlsl: <the text of tools/cleanedge-original.glsl> })
//
// With originalGlsl (cleanEdge's own shader, torcado's, MIT) the original is run too, in WebGL2, and the report says how many pixels the
// C scaler and the shader differ from it (cpuVsOriginal, gpuVsOriginal): it is the reference for cleanEdge, which has no JavaScript version.
//
// `await window.__scaleCheck('webgl2', { names: ['epx', 'xbrz'], scales: [3, 4, 6, 8] })` is the same for the scales above 2x (the Scale dropdown): see
// the comment before it at the end of this file (it needs no C scaler: the cascade of runs is checked against the shader itself, cleanEdge against its
// own shader at that factor).  OmniScale, which has no C version either, is checked the same way against SameBoy's own shader:
//
//   await window.__scaleCheck('webgl2', { names: ['omniscale'], scales: [2, 3, 4, 6, 8], originalOmniscale: <the text of tools/sameboy/OmniScale.fsh> })
//
// The report then has, for every scale, how many pixels differ from the original (omni.differing), by more than one level in a channel (omni.over1; the
// original and the page raise colours to a power with different rounding) and by how much at most, and how many of those lie off the middle lines of the
// pixels (omni.offMiddle, and omni.offMiddleOver1 for those by more than one level: for an odd scale the middle of a pixel is exactly at the half, where
// the original's own rounding decides which side it is on, so the pixels on the middle lines may differ by a lot and the others should not).
// Pictures with transparency are left out: the original has none.  The other scalers of SameBoy (tools/sameboy/) are compared with EmuShell's by
// `__sameboyCheck`, at the end of this file.
//
// `await window.__epxCheck()` shows that EPX and Scale2x are one algorithm (see the comment before it at the end of this file).
//
// __gpuCheck returns, for every scaler, how many pixels of how many differ from the C result on each kind of picture:
//   game     frames of the game as they are on the screen now (a few, 700 ms apart)
//   blocks   random pictures of a few colours in blocks, opaque
//   hud      the same with fully transparent blocks, like the information bar
//   alpha    random half-transparent pixels, which the game never makes (the scalers' alpha rules matter only here)
//   noise    16 random colours per pixel

(() => {
  const W = 320, H = 200;
  const IDS = { epx: 1, mmpx: 2, xbr: 3, xbra: 4, hq2x: 5, bilinear: 6, ubilinear: 7, eagle: 8, sai2x: 9, supersai: 10, supereagle: 11, cleanedge: 14, hq3x: 15, hq4x: 16, scale3x: 22 };
  const FAC = { hq3x: 3, hq4x: 4, scale3x: 3 };                    // how many times as large the result is (2 for the others)

  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  function makePictures(rand) {
    const pics = [];
    const palette = (n, alpha) => Array.from({ length: n }, () => {
      const a = alpha === 'random' ? Math.floor(rand() * 256) : 255;
      return ((a << 24) | (Math.floor(rand() * 256) << 16) | (Math.floor(rand() * 256) << 8) | Math.floor(rand() * 256)) >>> 0;
    });
    for (const [kind, n, block, alpha, hole] of [['blocks', 5, 6, 'opaque', 0], ['blocks', 3, 3, 'opaque', 0], ['hud', 6, 5, 'opaque', 0.45], ['alpha', 5, 4, 'random', 0], ['noise', 16, 1, 'opaque', 0]]) {
      const colours = palette(n, alpha), px = new Uint32Array(W * H);
      const cells = new Map();
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const key = `${Math.floor(x / block)},${Math.floor(y / block)}`;
          if (!cells.has(key) || block === 1) cells.set(key, rand() < hole ? 0 : colours[Math.floor(rand() * n)]);
          px[y * W + x] = cells.get(key);
        }
      }
      pics.push({ kind, px });
    }
    return pics;
  }
  async function gamePictures(count) {
    const M = window.__raptor.module, out = [];
    for (let n = 0; n < count; n++) {
      await new Promise((r) => setTimeout(r, 700));
      const mem = M.HEAPU8, fb = M._wasm_get_fb(), pal = M._wasm_get_pal(), p32 = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        const r = mem[pal + i * 3] & 63, g = mem[pal + i * 3 + 1] & 63, b = mem[pal + i * 3 + 2] & 63;
        p32[i] = 0xff000000 | (((b << 2) | (b >> 4)) << 16) | (((g << 2) | (g >> 4)) << 8) | ((r << 2) | (r >> 4));
      }
      const px = new Uint32Array(W * H);
      for (let i = 0; i < W * H; i++) px[i] = p32[mem[fb + i]];
      out.push({ kind: 'game', px });
    }
    return out;
  }

  // cleanEdge's own shader (Shadertoy form) run in WebGL2 for a 2x result: it reads the picture as `size` and puts the result pixel
  // at fragCoord / 2 of it, which is what the gist's Godot version does with UV; the result is 640x400 pixels, row 0 first
  function makeOriginalRunner(source, K = 2) {
    const canvas = document.createElement('canvas');
    canvas.width = W * K; canvas.height = H * K;
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: true, premultipliedAlpha: false });
    if (!gl) throw new Error('no WebGL2 for the original shader');
    const body = source
      .replace('vec2 size = iResolution.xy;', `vec2 size = vec2(${W}.0, ${H}.0);`)
      .replace('vec2 px = fragCoord.xy/iResolution.xy*size;', `vec2 px = fragCoord.xy / ${K}.0;`)
      .replace(/texture\(iChannel0,/g, 'texture(uTex,');
    const frag = `#version 300 es\nprecision highp float;\nprecision highp sampler2D;\nuniform sampler2D uTex;\nout vec4 oc;\n${body}\nvoid main() { mainImage(oc, gl_FragCoord.xy); }\n`;
    const sh = (type, text) => {
      const o = gl.createShader(type);
      gl.shaderSource(o, text);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;\nvoid main() { gl_Position = vec4(a, 0.0, 1.0); }\n'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(prog, 0, 'a');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.useProgram(prog);
    gl.uniform1i(gl.getUniformLocation(prog, 'uTex'), 0);
    return (px) => {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
      gl.viewport(0, 0, W * K, H * K);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const raw = new Uint8Array(W * K * H * K * 4);
      gl.readPixels(0, 0, W * K, H * K, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      return new Uint32Array(raw.buffer);
    };
  }
  const countDiff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };

  // One of SameBoy's own shaders (tools/sameboy/*.fsh, unchanged) in the wrapper of its MasterShader.fsh: the picture read in linear light (to the power
  // of 2.2, or of `gamma`: 1 leaves the colours as they are), the result written with the power of 1 / gamma, no frame blending.  The shader is told the
  // place in the picture of the pixel it makes (the position is fragCoord / output size; SameBoy turns it upside down for its own orientation, which is
  // not needed here) and the sizes; the result is K times the picture, 0xAABBGGRR pixels, row 0 first.
  function makeSameboyRunner(source, K, gamma = 2.2) {
    const canvas = document.createElement('canvas');
    canvas.width = W * K; canvas.height = H * K;
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: true, premultipliedAlpha: false });
    if (!gl) throw new Error('no WebGL2 for the original shader');
    const frag = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D image;
uniform vec2 output_resolution;
out vec4 frag_color;
#define equal(x, y) ((x) == (y))
#define inequal(x, y) ((x) != (y))
#define STATIC
#define GAMMA (${gamma.toFixed(2)})
vec4 _texture(sampler2D t, vec2 pos) { return pow(texture(t, pos), vec4(GAMMA)); }
vec4 texture_relative(sampler2D t, vec2 pos, vec2 offset) {
  vec2 input_resolution = vec2(textureSize(t, 0));
  return _texture(t, (floor(pos * input_resolution) + offset + vec2(0.5, 0.5)) / input_resolution);
}
#define texture _texture
${source}
void main() {
  vec2 position = gl_FragCoord.xy / output_resolution;
  vec2 input_resolution = vec2(textureSize(image, 0));
  frag_color = pow(scale(image, position, input_resolution, output_resolution), vec4(1.0 / GAMMA));
}
`;
    const sh = (type, text) => {
      const o = gl.createShader(type);
      gl.shaderSource(o, text);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;\nvoid main() { gl_Position = vec4(a, 0.0, 1.0); }\n'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(prog, 0, 'a');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.useProgram(prog);
    gl.uniform1i(gl.getUniformLocation(prog, 'image'), 0);
    gl.uniform2f(gl.getUniformLocation(prog, 'output_resolution'), W * K, H * K);
    const run = (px) => {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
      gl.viewport(0, 0, W * K, H * K);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const raw = new Uint8Array(W * K * H * K * 4);
      gl.readPixels(0, 0, W * K, H * K, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      return new Uint32Array(raw.buffer);
    };
    run.dispose = () => { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); };
    return run;
  }
  // how two results differ: pixels at all, pixels by more than one level in some channel, the largest difference, and how many of the differing ones are
  // off the middle lines of their picture pixel (for an odd scale; for an even one every difference is off them)
  function diffStats(a, b, K) {
    const mid = K % 2 ? (K - 1) / 2 : -1, width = W * K;
    let differing = 0, over1 = 0, max = 0, offMiddle = 0, offMiddleOver1 = 0, first = null;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      differing++;
      if (!first) first = { x: i % width, y: Math.floor(i / width), ours: a[i].toString(16), theirs: b[i].toString(16) };
      let m = 0;
      for (let sh = 0; sh < 32; sh += 8) m = Math.max(m, Math.abs(((a[i] >>> sh) & 255) - ((b[i] >>> sh) & 255)));
      if (m > 1) over1++;
      if (m > max) max = m;
      if ((i % width) % K !== mid && Math.floor(i / width) % K !== mid) { offMiddle++; if (m > 1) offMiddleOver1++; }
    }
    return { differing, over1, max, offMiddle, offMiddleOver1, first };
  }

  window.__gpuCheck = async function gpuCheck(rendererName, { names = Object.keys(IDS), games = 6, seed = 1, originalGlsl = '' } = {}) {
    const raptor = window.__raptor, M = raptor.module;
    const rend = await raptor.makeRenderer(rendererName);
    if (!rend) return { error: `no ${rendererName} renderer here` };
    const pics = [...(await gamePictures(games)), ...makePictures(rng(seed))];
    const report = {};
    const original = originalGlsl ? makeOriginalRunner(originalGlsl) : null;
    for (const name of names) {
      const row = {};
      for (const p of pics) {
        const gpu = await rend.scaleOnly(p.px, name);
        new Uint32Array(M.HEAPU8.buffer, M._wasm_scale_input(1), W * H).set(p.px);
        const o = M._wasm_scale_run(1, IDS[name]);
        const f = FAC[name] || 2;
        const cpu = new Uint32Array(M.HEAPU8.buffer.slice(o, o + W * H * f * f * 4));
        let diff = 0, first = null;
        for (let i = 0; i < cpu.length; i++) {
          if (cpu[i] !== gpu[i]) {
            diff++;
            if (!first) first = { x: i % (W * f), y: Math.floor(i / (W * f)), cpu: cpu[i].toString(16), gpu: gpu[i].toString(16) };
          }
        }
        const cell = row[p.kind] || (row[p.kind] = { pictures: 0, differing: 0, pixels: 0 });
        cell.pictures++;
        if (original && name === 'cleanedge') {
          const ref = original(p.px);
          cell.cpuVsOriginal = (cell.cpuVsOriginal || 0) + countDiff(cpu, ref);
          cell.gpuVsOriginal = (cell.gpuVsOriginal || 0) + countDiff(gpu, ref);
        }
        if (diff) { cell.differing++; cell.pixels += diff; if (!cell.first) cell.first = first; }
      }
      report[name] = row;
    }
    return report;
  };

  // Depixelizing Pixel Art: the rendering stage on the card against the whole C version (the graph stages of both are the same C code).  The pictures
  // are the same kinds as above; the card's floats and the C code's doubles may differ a little, so it counts the pixels that differ at all, those
  // that differ by more than 2 in some channel, and the largest difference.
  //   await window.__depixelCheck('webgl2')            // or 'webgl', 'webgpu'; { k: 4 } for the 4x
  window.__depixelCheck = async function depixelCheck(rendererName, { k = 2, games = 4, seed = 1 } = {}) {
    const raptor = window.__raptor, M = raptor.module;
    const rend = await raptor.makeRenderer(rendererName);
    if (!rend) return { error: `no ${rendererName} renderer here` };
    if (!rend.depixel) return { error: `${rendererName} cannot do the depixelizing stage here` };
    const { packDepixelGraph } = await import(new URL('shell/depixel-graph.js', location.href).href);
    const pics = [...(await gamePictures(games)), ...makePictures(rng(seed)).filter((p) => p.kind !== 'alpha')];
    const out = {};
    for (const p of pics) {
      const ptr = M._wasm_scale_input(0);
      new Uint32Array(M.HEAPU8.buffer, ptr, W * H).set(p.px);
      const t0 = performance.now();
      const graph = packDepixelGraph(M, ptr);
      const tGraph = performance.now() - t0;
      const gpu = await rend.depixelOnly(p.px, graph, k);
      new Uint32Array(M.HEAPU8.buffer, M._wasm_scale_input(1), W * H).set(p.px);
      const t1 = performance.now();
      const o = M._wasm_scale_run(1, k === 4 ? 13 : 12);
      const tCpu = performance.now() - t1;
      const cpu = new Uint32Array(M.HEAPU8.buffer.slice(o, o + W * H * k * k * 4));
      let diff = 0, big = 0, max = 0;
      for (let i = 0; i < cpu.length; i++) {
        if (cpu[i] === gpu[i]) continue;
        diff++;
        let m = 0;
        for (let sh = 0; sh < 32; sh += 8) m = Math.max(m, Math.abs(((cpu[i] >>> sh) & 255) - ((gpu[i] >>> sh) & 255)));
        if (m > 2) big++;
        if (m > max) max = m;
      }
      const c = out[p.kind] || (out[p.kind] = { pictures: 0, pixels: cpu.length, differing: 0, over2: 0, maxDelta: 0, graphMs: 0, cpuMs: 0 });
      c.pictures++; c.differing += diff; c.over2 += big; c.maxDelta = Math.max(c.maxDelta, max);
      c.graphMs += tGraph; c.cpuMs += tCpu;
    }
    for (const c of Object.values(out)) { c.graphMs = Math.round(c.graphMs / c.pictures); c.cpuMs = Math.round(c.cpuMs / c.pictures); }
    return out;
  };
  // The scales above 2x (the Scale dropdown).  For every scaler and scale it makes the result on the card, and checks
  //   cascade   (the scalers that make 2x and are run again for 4x and 8x) the result is what the 2x shader makes of the result of the run before
  //             it, as a picture of its own (scaleRaw): the number of pixels that differ, 0 when the runs are chained right
  //   original  (cleanEdge, with originalGlsl) the pixels that differ from torcado's own shader at that factor
  //   hash      of every result, to compare between the renderers (the same on all three, give or take a level in a channel on WebGPU)
  //   await window.__scaleCheck('webgl2', { names: ['epx'], scales: [4, 8] })
  const fnv = (a) => { let h = 2166136261; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619); return (h >>> 0).toString(16); };
  window.__scaleCheck = async function scaleCheck(rendererName, { names = ['epx', 'xbrz', 'cleanedge'], scales = [3, 4, 6, 8], games = 2, seed = 1, originalGlsl = '', originalOmniscale = '' } = {}) {
    const raptor = window.__raptor;
    const rend = await raptor.makeRenderer(rendererName);
    if (!rend) return { error: `no ${rendererName} renderer here` };
    const made = makePictures(rng(seed));
    const pics = [...(await gamePictures(games)), ...(originalOmniscale ? made.filter((p) => p.kind !== 'hud' && p.kind !== 'alpha') : made.slice(0, 3))];
    const report = {};
    for (const name of names) {
      for (const scale of scales) {
        const key = `${name}@${scale}`;
        const cell = report[key] = { pictures: 0, cascade: 0, original: 0, hashes: [] };
        let originalRun = null, omniscaleRun = null;
        for (const p of pics) {
          let out;
          try { out = await rend.scaleOnly(p.px, name, scale); } catch (e) { cell.error = String(e && e.message || e); break; }
          cell.pictures++;
          cell.size = `${out.length / (W * H * scale * scale)}`;
          cell.hashes.push(fnv(out));
          if (name === 'omniscale' && originalOmniscale && p.kind !== 'hud' && p.kind !== 'alpha') {
            omniscaleRun = omniscaleRun || makeSameboyRunner(originalOmniscale, scale);
            const d = diffStats(out, omniscaleRun(p.px), scale);
            const o = cell.omni || (cell.omni = { pictures: 0, pixels: 0, differing: 0, over1: 0, max: 0, offMiddle: 0, offMiddleOver1: 0 });
            o.pictures++; o.pixels += out.length; o.differing += d.differing; o.over1 += d.over1; o.offMiddle += d.offMiddle; o.offMiddleOver1 += d.offMiddleOver1; o.max = Math.max(o.max, d.max);
          }
          if (name === 'cleanedge' && originalGlsl) {
            originalRun = originalRun || makeOriginalRunner(originalGlsl, scale);
            const ref = originalRun(p.px);
            cell.original += countDiff(out, ref);
            if (!cell.first) {
              for (let i = 0; i < out.length; i++) {
                if (out[i] !== ref[i]) { cell.first = { x: i % (W * scale), y: Math.floor(i / (W * scale)), kind: p.kind, gpu: out[i].toString(16), original: ref[i].toString(16) }; break; }
              }
            }
          }
        }
      }
    }
    // the cascade: 4x = 2x of the 2x result, 8x = 2x of the 4x result (for the scalers that make 2x)
    for (const name of names) {
      if (['xbrz', 'cleanedge', 'omniscale', 'sbbilinear', 'sbsmooth', 'sbsharp', 'sbaa2x', 'sbaa4x', 'sblegacy', 'sbaalegacy'].includes(name)) continue;   // they make their size at once
      for (const p of pics) {
        const r2 = await rend.scaleOnly(p.px, name, 2);
        const r4 = await rend.scaleOnly(p.px, name, 4);
        const again = await rend.scaleRaw(r2, W * 2, H * 2, name, 2);
        const cell = report[`${name}@4`] || (report[`${name}@4`] = { pictures: 0, cascade: 0, original: 0, hashes: [] });
        cell.cascade += countDiff(r4, again);
        if (scales.includes(8)) {
          const r8 = await rend.scaleOnly(p.px, name, 8);
          const again8 = await rend.scaleRaw(r4, W * 4, H * 4, name, 2);
          const cell8 = report[`${name}@8`] || (report[`${name}@8`] = { pictures: 0, cascade: 0, original: 0, hashes: [] });
          cell8.cascade += countDiff(r8, again8);
        }
      }
    }
    return report;
  };

  // One of SameBoy's screen effects (tools/sameboy/CRT.fsh, FlatCRT.fsh, LCD.fsh, MonoLCD.fsh, unchanged but for one thing: GLSL ES 3.00 does not take `1 / x` for a float,
  // which CRT.fsh has once) in the wrapper of its MasterShader.fsh, on a picture of inW x inH pixels, for a screen of outW x outH: the result as 0xAABBGGRR pixels, top row first.
  function makeSameboyEffectRunner(source, inW, inH, outW, outH) {
    const canvas = document.createElement('canvas');
    canvas.width = outW; canvas.height = outH;
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: true, premultipliedAlpha: false });
    if (!gl) throw new Error('no WebGL2 for the original shader');
    const frag = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D image;
uniform vec2 output_resolution;
out vec4 frag_color;
#define equal(x, y) ((x) == (y))
#define inequal(x, y) ((x) != (y))
#define STATIC
#define GAMMA (2.2)
vec4 _texture(sampler2D t, vec2 pos) { return pow(texture(t, pos), vec4(GAMMA)); }
vec4 texture_relative(sampler2D t, vec2 pos, vec2 offset) {
  vec2 input_resolution = vec2(textureSize(t, 0));
  return _texture(t, (floor(pos * input_resolution) + offset + vec2(0.5, 0.5)) / input_resolution);
}
#define texture _texture
${source.replace('float y_multiplier = 1 / y_curve;', 'float y_multiplier = 1.0 / y_curve;')}
void main() {
  vec2 position = gl_FragCoord.xy / output_resolution;
  position.y = 1.0 - position.y;
  vec2 input_resolution = vec2(textureSize(image, 0));
  frag_color = pow(scale(image, position, input_resolution, output_resolution), vec4(1.0 / GAMMA));
}
`;
    const sh = (type, text) => {
      const o = gl.createShader(type);
      gl.shaderSource(o, text);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;\nvoid main() { gl_Position = vec4(a, 0.0, 1.0); }\n'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(prog, 0, 'a');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, inW, inH);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.useProgram(prog);
    gl.uniform1i(gl.getUniformLocation(prog, 'image'), 0);
    gl.uniform2f(gl.getUniformLocation(prog, 'output_resolution'), outW, outH);
    const run = (px) => {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, inW, inH, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
      gl.viewport(0, 0, outW, outH);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const raw = new Uint8Array(outW * outH * 4);
      gl.readPixels(0, 0, outW, outH, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      const bottomUp = new Uint32Array(raw.buffer), out = new Uint32Array(outW * outH);
      for (let y = 0; y < outH; y++) out.set(bottomUp.subarray((outH - 1 - y) * outW, (outH - y) * outW), y * outW);
      for (let i = 0; i < out.length; i++) out[i] |= 0xff000000;                 // (the CRTs scale the alpha at the edge of the screen too; the page's screen is opaque: the colours are compared)
      return out;
    };
    run.dispose = () => { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); };
    return run;
  }

  // EPX and Scale2x are one algorithm: the rule as the MacTech article of 1999 words it (Eric Johnston, 1992) and the rule as scale2x.it gives it (Andrea Mazzoleni,
  // 2001) give the same four pixels for every way a pixel and its four neighbours can be equal or different, and EmuShell's EPX gives them too.  This runs the scaler of
  // the game's module (the C one, id 1) and the shader of each renderer on all 5^5 = 3125 neighbourhoods of five colours (a 3x3 block of a picture for each) and counts those
  // that differ from either rule:
  //   await window.__epxCheck()       // { rules: { neighbourhoods, differ }, c: { tests, differFromEpxRule, differFromScale2xRule }, webgl: ..., webgl2: ..., webgpu: ... }
  window.__epxCheck = async function epxCheck(renderers = ['webgl', 'webgl2', 'webgpu']) {
    // P the pixel, A above, B right, C left, D below; P1 top left (parents A and C), P2 top right (A and B), P3 bottom left (C and D), P4 bottom right (D and B)
    const epx = (P, A, B, C, D) => {
      if ([A, B, C, D].some((x) => [A, B, C, D].filter((y) => y === x).length >= 3)) return [P, P, P, P];       // "if at least three of the parents are identical, do nothing"
      const child = (x, y) => (x === y ? x : P);                                                              // "if any two parents are equal in color, make the child that color"
      return [child(A, C), child(A, B), child(C, D), child(D, B)];
    };
    // E the pixel, B above, D left, F right, H below
    const scale2x = (E, B, D, F, H) => [D === B && B !== F && D !== H ? D : E, B === F && B !== D && F !== H ? F : E, D === H && D !== B && H !== F ? D : E, H === F && D !== H && B !== F ? F : E];
    const COLOURS = [0xff0000ff, 0xff00ff00, 0xffff0000, 0xff00ffff, 0xffff00ff], across = Math.floor(W / 3);
    const pic = new Uint32Array(W * H).fill(COLOURS[0]), tests = [];
    let rulesDiffer = 0;
    for (let k = 0; k < 3125; k++) {
      const [P, up, right, left, down] = [0, 1, 2, 3, 4].map((i) => Math.floor(k / 5 ** i) % 5);
      const x0 = (k % across) * 3, y0 = Math.floor(k / across) * 3, put = (dx, dy, c) => { pic[(y0 + dy) * W + x0 + dx] = COLOURS[c]; };
      put(1, 1, P); put(1, 0, up); put(2, 1, right); put(0, 1, left); put(1, 2, down);
      const e = epx(P, up, right, left, down), t = scale2x(P, up, left, right, down);
      if (e.join() !== t.join()) rulesDiffer++;
      tests.push({ x: x0 + 1, y: y0 + 1, epx: e.map((c) => COLOURS[c]), scale2x: t.map((c) => COLOURS[c]) });
    }
    const judge = (out) => {
      let badEpx = 0, badScale2x = 0;
      for (const t of tests) {
        const got = [out[(2 * t.y) * 2 * W + 2 * t.x], out[(2 * t.y) * 2 * W + 2 * t.x + 1], out[(2 * t.y + 1) * 2 * W + 2 * t.x], out[(2 * t.y + 1) * 2 * W + 2 * t.x + 1]];
        if (got.some((v, i) => v !== t.epx[i])) badEpx++;
        if (got.some((v, i) => v !== t.scale2x[i])) badScale2x++;
      }
      return { tests: tests.length, differFromEpxRule: badEpx, differFromScale2xRule: badScale2x };
    };
    const M = window.__raptor.module, report = { rules: { neighbourhoods: 3125, differ: rulesDiffer } };
    new Uint32Array(M.HEAPU8.buffer, M._wasm_scale_input(1), W * H).set(pic);
    const o = M._wasm_scale_run(1, IDS.epx);
    report.c = judge(new Uint32Array(M.HEAPU8.buffer.slice(o, o + W * H * 4 * 4)));
    for (const name of renderers) {
      const rend = await window.__raptor.makeRenderer(name);
      report[name] = rend ? judge(await rend.scaleOnly(pic, 'epx', 2)) : 'not available';
    }
    return report;
  };

  // The effects of EmuShell against SameBoy's own shaders (the text of tools/sameboy/*.fsh in `sources`, by name: CRT, FlatCRT, LCD, MonoLCD).  Each of `cases` is
  // { effect: 'crt' | 'flatcrt' | 'lcd' | 'monolcd', ow, oh, scaler?, scale? }: the renderer draws the 320x200 picture through the effect at ow x oh pixels (with a browser
  // filter as the scaler: what SameBoy's own effects see), or, with a scaler and its scale, the scaler's result (the effect then sees 320*scale x 200*scale cells), and SameBoy's shader
  // is run on the same picture (or the scaler's result) at that size.  The report says, per kind of picture, how many pixels differ, by more than one level, and by how
  // much at most; the 4 pixels along the edge of the CRT's corners are where a derivative (fwidth) is taken, and may differ by the card's own arithmetic.
  //   await window.__effectCheck('webgl2', { sources: { LCD: <text> }, cases: [{ effect: 'lcd', ow: 1280, oh: 800 }] })
  window.__effectCheck = async function effectCheck(rendererName, { sources, cases, games = 2, seed = 1 } = {}) {
    const raptor = window.__raptor;
    const rend = await raptor.makeRenderer(rendererName);
    if (!rend) return { error: `no ${rendererName} renderer here` };
    const FILE = { crt: 'CRT', flatcrt: 'FlatCRT', lcd: 'LCD', monolcd: 'MonoLCD' };
    const pics = [...(await gamePictures(games)), ...makePictures(rng(seed)).filter((p) => p.kind === 'blocks' || p.kind === 'noise')];
    const report = {};
    for (const c of cases) {
      const label = `${c.effect}${c.scaler ? ` on ${c.scaler}@${c.scale}` : ''} ${c.ow}x${c.oh}`;
      const k = c.scaler ? c.scale : 1, lw = W * k, lh = H * k;
      const row = {};
      let theirs;
      try { theirs = makeSameboyEffectRunner(sources[FILE[c.effect]], lw, lh, c.ow, c.oh); } catch (e) { report[label] = { error: String(e && e.message || e) }; continue; }
      for (const p of pics) {
        let mine;
        try {
          rend.setPicture(p.px);
          rend.draw({ cw: lw, ch: lh, algo: c.scaler || '', scale: c.scaler ? c.scale : 0, top: 'src', smooth: false, draws: [{ mode: 0, tex: 'pic', dst: [0, 0, lw, lh], src: [0, 0, 1, 1] }], effect: { name: c.effect, lw, lh, ow: c.ow, oh: c.oh } });
          mine = await rend.readCanvas();
        } catch (e) { row.error = String(e && e.message || e); break; }
        const input = c.scaler ? await rend.scaleOnly(p.px, c.scaler, c.scale) : p.px;
        const d = diffStats(mine, theirs(input), 2);
        const cell = row[p.kind] || (row[p.kind] = { pictures: 0, pixels: 0, differing: 0, over1: 0, max: 0 });
        cell.pictures++; if (d.first && !cell.first) cell.first = d.first; cell.pixels += mine.length; cell.differing += d.differing; cell.over1 += d.over1; cell.max = Math.max(cell.max, d.max);
      }
      report[label] = row;
      theirs.dispose();
    }
    return report;
  };

  // All of SameBoy's scalers against EmuShell's: every one of `cases` makes the result of EmuShell's scaler `ours` (on this renderer, at `scale`) and that of
  // SameBoy's own shader `theirs` (the text of tools/sameboy/<theirs>.fsh in `sources`, run unchanged in WebGL 2 in the wrapper of its MasterShader.fsh) for
  // the same pictures, and counts the pixels that differ.  `ours` may be left out for a case that only runs SameBoy's shader (the counts are then of it
  // against a second shader, `theirs2`).  `gamma` (default 2.2, as SameBoy has it) and `replace` ([[text, new text]]: constants of the shader) make the variants
  // that find out where a difference comes from.  Only pictures without transparency (SameBoy has none): frames of the game, blocks of a few colours, noise.
  //   await window.__sameboyCheck('webgl2', { sources: { Scale2x: <text> }, cases: [{ ours: 'epx', scale: 2, theirs: 'Scale2x' }] })
  // Per case and kind of picture: pixels (all), differing, over1 (by more than one level in some channel), max (the largest difference in a channel), and
  // offMiddle / offMiddleOver1 (those off the middle lines of the picture pixels: for an odd scale the shader's choice of side is there exactly at the tie).
  // Every way the eight neighbours of a pixel can be one of three colours (3^8 = 6561 pictures of 3x3 pixels, the centre always the first colour), tiled in
  // a picture of 320x200: what a scaler of the HQ kind decides from, with nothing else in the way (no thresholds that matter: the colours are far apart in
  // every component).  `letters` of a test is its neighbours in reading order, the centre left out.
  const PATTERN_COLOURS = [0xff3264c8, 0xffdca01e, 0xffb42878];                       // 0xAABBGGRR: (200,100,50), (30,160,220), (120,40,180)
  function makePatternPicture() {
    const px = new Uint32Array(W * H).fill(PATTERN_COLOURS[0]), tests = [], across = Math.floor(W / 3);
    for (let n = 0; n < 6561; n++) {
      const x0 = (n % across) * 3, y0 = Math.floor(n / across) * 3;
      let letters = '', v = n;
      for (let k = 0; k < 9; k++) {
        const c = k === 4 ? 0 : v % 3;
        if (k !== 4) v = Math.floor(v / 3);
        px[(y0 + Math.floor(k / 3)) * W + x0 + (k % 3)] = PATTERN_COLOURS[c];
        if (k !== 4) letters += 'ABC'[c];
      }
      tests.push({ x: x0 + 1, y: y0 + 1, letters });
    }
    return { px, tests };
  }
  // how the results of two scalers for the pattern picture differ, per test: a test differs when any of the K x K pixels of its centre differs by more than one
  // level; `cells` counts the differing pixels by their place in the K x K of the centre (row by row, row 0 of the picture first)
  function patternDiff(a, b, K, tests) {
    const width = W * K, bad = [], cells = new Array(K * K).fill(0);
    for (const t of tests) {
      let worst = 0;
      for (let j = 0; j < K; j++) {
        for (let i = 0; i < K; i++) {
          const o = (t.y * K + j) * width + t.x * K + i;
          let w = 0;
          for (let sh = 0; sh < 32; sh += 8) w = Math.max(w, Math.abs(((a[o] >>> sh) & 255) - ((b[o] >>> sh) & 255)));
          if (w > 1) cells[j * K + i]++;
          worst = Math.max(worst, w);
        }
      }
      if (worst > 1) bad.push({ letters: t.letters, worst, x: t.x, y: t.y });
    }
    bad.cells = cells;
    return bad;
  }

  window.__sameboyCheck = async function sameboyCheck(rendererName, { sources, cases, games = 3, seed = 1 } = {}) {
    const raptor = window.__raptor;
    const rend = await raptor.makeRenderer(rendererName);
    if (!rend) return { error: `no ${rendererName} renderer here` };
    const pics = [...(await gamePictures(games)), ...makePictures(rng(seed)).filter((p) => p.kind === 'blocks' || p.kind === 'noise')];
    const report = {};
    for (const c of cases) {
      const label = c.label || `${c.ours || c.theirs2}@${c.scale} vs ${c.theirs}`;
      const prepare = (name) => {
        let text = sources[name];
        if (!text) throw new Error(`no source for ${name}`);
        for (const [from, to] of c.replace || []) text = text.split(from).join(to);
        return makeSameboyRunner(text, c.scale, c.gamma || 2.2);
      };
      let theirs, other;
      if (c.vsC) {                                        // not SameBoy's shader: the C scaler of the game's module (scaler id c.vsC, the same as the shader's)
        const M = raptor.module;
        theirs = (px) => { new Uint32Array(M.HEAPU8.buffer, M._wasm_scale_input(1), W * H).set(px); const o = M._wasm_scale_run(1, c.vsC); return new Uint32Array(M.HEAPU8.buffer.slice(o, o + W * H * c.scale * c.scale * 4)); };
      } else try { theirs = prepare(c.theirs); other = c.theirs2 ? makeSameboyRunner(sources[c.theirs2], c.scale, c.gamma || 2.2) : null; } catch (e) { report[label] = { error: String(e && e.message || e) }; continue; }
      const row = {};
      if (c.patterns) {                                   // the 6561 patterns of the neighbours instead of pictures
        const pat = makePatternPicture();
        let mine;
        try { mine = other ? other(pat.px) : await rend.scaleOnly(pat.px, c.ours, c.scale); } catch (e) { row.error = String(e && e.message || e); report[label] = row; if (theirs.dispose) theirs.dispose(); continue; }
        const ref = theirs(pat.px);
        const bad = patternDiff(mine, ref, c.scale, pat.tests);
        row.patterns = { tests: pat.tests.length, differing: bad.length, cells: bad.cells, examples: bad.slice(0, c.examples || 6).map((b) => `${b.letters.slice(0, 3)}/${b.letters.slice(3, 5)}/${b.letters.slice(5)} (${b.worst})`) };
        if (c.dump && bad.length) {                       // the K x K pixels of the first test that differs, from both (hex colours, row by row)
          const t = bad[0], K = c.scale, grab = (a) => Array.from({ length: K }, (_, j) => Array.from({ length: K }, (_, i) => a[(t.y * K + j) * W * K + t.x * K + i].toString(16)).join(' '));
          row.patterns.dump = { letters: t.letters, ours: grab(mine), theirs: grab(ref) };
        }
        report[label] = row;
        if (theirs.dispose) theirs.dispose();
        continue;
      }
      for (const p of pics) {
        let mine;
        try { mine = other ? other(p.px) : await rend.scaleOnly(p.px, c.ours, c.scale); } catch (e) { row.error = String(e && e.message || e); break; }
        const d = diffStats(mine, theirs(p.px), c.scale);
        const cell = row[p.kind] || (row[p.kind] = { pictures: 0, pixels: 0, differing: 0, over1: 0, max: 0, offMiddle: 0, offMiddleOver1: 0 });
        cell.pictures++; if (d.first && !cell.first) cell.first = d.first; cell.pixels += mine.length; cell.differing += d.differing; cell.over1 += d.over1; cell.offMiddle += d.offMiddle; cell.offMiddleOver1 += d.offMiddleOver1; cell.max = Math.max(cell.max, d.max);
      }
      report[label] = row;
      if (theirs.dispose) theirs.dispose();
      if (other && other.dispose) other.dispose();
    }
    return report;
  };


  // Counts into `row` how two results of the same picture differ (RGBA bytes; `ours` as the renderer's Uint32Array); c: { name, w, scale, ignoreAlpha }
  function tally(row, ours, theirs, c) {
    const a = new Uint8Array(ours.buffer, ours.byteOffset, ours.byteLength), b = theirs instanceof Uint8Array ? theirs : new Uint8Array(theirs.buffer, theirs.byteOffset, theirs.byteLength);
    row.pictures++;
    let bad = 0;
    for (let p = 0; p < a.length; p += 4) {
      let m = 0;
      for (let k = 0; k < (c.ignoreAlpha ? 3 : 4); k++) if (!(c.skip && c.skip.includes(k))) m = Math.max(m, Math.abs(a[p + k] - b[p + k]));
      row.pixels++;
      if (!m) continue;
      bad++; row.differing++; row.sum += m; if (m > 1) { row.over1++; const key = `${((p / 4) % (c.w * c.scale)) % c.scale},${Math.floor(p / 4 / (c.w * c.scale)) % c.scale}`; row.over1Cells = row.over1Cells || {}; row.over1Cells[key] = (row.over1Cells[key] || 0) + 1; const pk = `${c.name}:${Math.floor(((p / 4) % (c.w * c.scale)) / c.scale)},${Math.floor(Math.floor(p / 4 / (c.w * c.scale)) / c.scale)}`; row.over1Px = row.over1Px || {}; row.over1Px[pk] = (row.over1Px[pk] || 0) + 1; const ppx = Math.floor(((p / 4) % (c.w * c.scale)) / c.scale), ppy = Math.floor(Math.floor(p / 4 / (c.w * c.scale)) / c.scale); if (ppx < 2 || ppy < 2) row.over1Edge = (row.over1Edge || 0) + 1; else row.over1Inner = (row.over1Inner || 0) + 1; if (!row.over1First) row.over1First = { picture: c.name, x: (p / 4) % (c.w * c.scale), y: Math.floor(p / 4 / (c.w * c.scale)), ours: Array.from(a.slice(p, p + 4)), theirs: Array.from(b.slice(p, p + 4)) }; } if (m > row.max) row.max = m;
      if (!row.first) row.first = { picture: c.name, x: (p / 4) % (c.w * c.scale), y: Math.floor(p / 4 / (c.w * c.scale)), ours: Array.from(a.slice(p, p + 4)), theirs: Array.from(b.slice(p, p + 4)) };
    }
    if (!bad) row.identical++; else row.differ.push(c.name);
  }
  const newRow = () => ({ pictures: 0, identical: 0, pixels: 0, differing: 0, over1: 0, max: 0, sum: 0, first: null, differ: [] });

  // The filters of PixelFilterJS against EmuShell's shaders.  PixelFilterJS's output is made in Node (tools/pixelfilterjs.mjs) and passed in as bytes: each of `cases`
  // is { label, ours, scale, w, h, input, theirs, ignoreAlpha? } with input the w x h RGBA picture and theirs what the filter made of it (w*scale x h*scale RGBA), both
  // base64; the renderer's shader `ours` makes the same at `scale`.  The report gives per label how many pictures were identical and, over all of them, how many
  // pixels differ, by more than one level in a channel (over1), by how much at most, and the mean difference of those that differ.
  //   await window.__pfjsCheck('webgl2', { cases: [{ label: 'super2x', ours: 'super2x', scale: 2, w, h, input, theirs }] })
  window.__pfjsCheck = async function pfjsCheck(rendererName, { cases } = {}) {
    const rend = await window.__raptor.makeRenderer(rendererName);
    if (!rend) return { error: `no ${rendererName} renderer here` };
    const bytes = (b64) => { const t = atob(b64), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
    const report = {};
    for (const c of cases) {
      const row = report[c.label] || (report[c.label] = newRow());
      let mine;
      try {
        const input = bytes(c.input);
        mine = await rend.scaleRaw(new Uint32Array(input.buffer), c.w, c.h, c.ours, c.scale);
      } catch (e) { row.error = String(e && e.message || e); continue; }
      tally(row, mine, bytes(c.theirs), c);
    }
    if (rend.dispose) rend.dispose();
    return report;
  };

  // A single-pass shader of libretro's glsl-shaders (RetroArch's GLSL: the VERTEX and FRAGMENT halves in one file, its attributes and uniforms), run unchanged in WebGL 2
  // on a picture w x h at K times its size, with nearest pixels, the way a RetroArch pass without filtering sees it.  `replace` is [[text, new text]] for the source.
  function makeLibretroRunner(source, K, replace = [], linear = false, screen = false) {
    for (const [from, to] of replace) source = source.split(from).join(to);
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: true, premultipliedAlpha: false });
    if (!gl) throw new Error('no WebGL2 for the original shader');
    const sh = (type, stage) => {
      const o = gl.createShader(type);
      gl.shaderSource(o, `#version 300 es\n#define ${stage}\nprecision highp float;\nprecision highp int;\n${source}`);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(`${stage}: ${gl.getShaderInfoLog(o)}`);
      return o;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'VERTEX'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'FRAGMENT'));
    gl.bindAttribLocation(prog, 0, 'VertexCoord');
    gl.bindAttribLocation(prog, 1, 'TexCoord');
    gl.bindAttribLocation(prog, 2, 'COLOR');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(screen ? [-1, -1, 0, 1, 0, 1, 0, 0, 3, -1, 0, 1, 2, 1, 0, 0, -1, 3, 0, 1, 0, -1, 0, 0] : [-1, -1, 0, 1, 0, 0, 0, 0, 3, -1, 0, 1, 2, 0, 0, 0, -1, 3, 0, 1, 0, 2, 0, 0]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttrib4f(2, 1, 1, 1, 1);
    gl.useProgram(prog);
    const u = (n) => gl.getUniformLocation(prog, n);
    const run = (px, w, h) => {
      canvas.width = w * K; canvas.height = h * K;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.uniformMatrix4fv(u('MVPMatrix'), false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
      gl.uniform1i(u('FrameDirection'), 1); gl.uniform1i(u('FrameCount'), 0);
      gl.uniform2f(u('OutputSize'), w * K, h * K); gl.uniform2f(u('TextureSize'), w, h); gl.uniform2f(u('InputSize'), w, h); gl.uniform2f(u('OrigInputSize'), w, h);
      gl.uniform1i(u('Texture'), 0);
      gl.viewport(0, 0, w * K, h * K);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const raw = new Uint8Array(w * K * h * K * 4);
      gl.readPixels(0, 0, w * K, h * K, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      gl.deleteTexture(tex);
      const out = new Uint32Array(raw.buffer);
      if (!screen) return out;
      const flipped = new Uint32Array(out.length), cols = w * K, rows = h * K;               // (rows from the top of the picture, like the page's canvas)
      for (let y = 0; y < rows; y++) flipped.set(out.subarray((rows - 1 - y) * cols, (rows - y) * cols), y * cols);
      return flipped;
    };
    run.dispose = () => { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); };
    return run;
  }
  // A chain of passes of libretro's glsl-shaders (a .glslp preset), run unchanged in WebGL 2: `passes` is [{ source, replace?, sx?, sy?, viewport? }], the output of a pass being
  // `viewport` (w*K x h*K) or its input times sx, sy (default 1; the scale_type = source of the preset), drawn into an RGBA8 picture of its own, nearest pixels, edge pixels beyond the
  // edge, which the next pass reads as Texture (and the ones before it as PassPrev2Texture, PassPrev3Texture, ...; the picture itself is the input of pass 0).  The last pass
  // must make w*K x h*K; its result is returned as the single-pass runner returns it.
  // `exact`: the original works out where it reads from in its vertex shader and passes it on as varyings, which are interpolated over the big triangle with an error of up to
  // 1e-5 of a pixel, as much as the 1.00001 it multiplies its positions by to break ties lets through for the first row and column; with exact the positions are worked out in the
  // fragment shader from gl_FragCoord instead (the same formulas, no interpolation)
  function exactCoords(source) {
    const offs = {};
    for (const m of source.matchAll(/\b(c\d\d)\s*=\s*\(screenCoords\s*\+\s*vec2\(([^)]*)\)\)\s*\/\s*TextureSize\s*;/g)) offs[m[1]] = m[2];
    const SC = '((gl_FragCoord.xy / OutputSize) * 1.00001 * TextureSize - vec2(0.5))';
    return source.replace(/^(COMPAT_VARYING COMPAT_PRECISION_HIGHP vec2 (\w+);)[ \t]*$/gm, (line, decl, name) => {
      let def = null;
      if (name === 'screenCoords') def = SC;
      else if (offs[name]) def = `((${SC} + vec2(${offs[name]})) / TextureSize)`;
      else if (name === 'passCoords') def = 'c05';
      return def ? `#ifdef FRAGMENT\n#define ${name} ${def}\n#else\n${decl}\n#endif` : line;
    });
  }
  function makeLibretroChain(passes, K, exact = false) {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: true, premultipliedAlpha: false });
    if (!gl) throw new Error('no WebGL2 for the original shader');
    const progs = passes.map((pass, n) => {
      let source = pass.source;
      if (exact) source = exactCoords(source);
      for (const [from, to] of pass.replace || []) source = source.split(from).join(to);
      const sh = (type, stage) => {
        const o = gl.createShader(type);
        gl.shaderSource(o, `#version 300 es\n#define ${stage}\nprecision highp float;\nprecision highp int;\n${source}`);
        gl.compileShader(o);
        if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(`pass ${n} ${stage}: ${gl.getShaderInfoLog(o)}`);
        return o;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'VERTEX'));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'FRAGMENT'));
      gl.bindAttribLocation(prog, 0, 'VertexCoord');
      gl.bindAttribLocation(prog, 1, 'TexCoord');
      gl.bindAttribLocation(prog, 2, 'COLOR');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`pass ${n}: ${gl.getProgramInfoLog(prog)}`);
      return prog;
    });
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 1, 0, 0, 0, 0, 3, -1, 0, 1, 2, 0, 0, 0, -1, 3, 0, 1, 0, 2, 0, 0]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttrib4f(2, 1, 1, 1, 1);
    const nearest = (t) => { for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
    const run = (px, w, h) => {
      canvas.width = w * K; canvas.height = h * K;
      const tex0 = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
      nearest();
      const inputs = [{ tex: tex0, w, h }], made = [tex0], fbos = [];
      passes.forEach((pass, n) => {
        const prog = progs[n], last = n === passes.length - 1, input = inputs[n];
        const ow = pass.viewport || last ? w * K : Math.round(input.w * (pass.sx || 1)), oh = pass.viewport || last ? h * K : Math.round(input.h * (pass.sy || 1));
        let out = null;
        if (!last) {
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ow, oh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          nearest();
          const fbo = gl.createFramebuffer();
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
          made.push(tex); fbos.push(fbo);
          out = { tex, w: ow, h: oh };
        } else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.useProgram(prog);
        const u = (name) => gl.getUniformLocation(prog, name);
        gl.uniformMatrix4fv(u('MVPMatrix'), false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
        gl.uniform1i(u('FrameDirection'), 1); gl.uniform1i(u('FrameCount'), 0);
        gl.uniform2f(u('OutputSize'), ow, oh); gl.uniform2f(u('TextureSize'), input.w, input.h); gl.uniform2f(u('InputSize'), input.w, input.h); gl.uniform2f(u('OrigInputSize'), w, h);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, input.tex); gl.uniform1i(u('Texture'), 0);
        for (let m = 2; m <= n + 1; m++) {                              // PassPrevM: the input of the pass M-1 passes before this one
          const prev = inputs[n + 1 - m];
          gl.activeTexture(gl.TEXTURE0 + m - 1); gl.bindTexture(gl.TEXTURE_2D, prev.tex);
          gl.uniform1i(u(`PassPrev${m}Texture`), m - 1); gl.uniform2f(u(`PassPrev${m}TextureSize`), prev.w, prev.h);
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.viewport(0, 0, ow, oh);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (out) inputs.push(out);
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const raw = new Uint8Array(w * K * h * K * 4);
      gl.readPixels(0, 0, w * K, h * K, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      for (const t of made) gl.deleteTexture(t);
      for (const f of fbos) gl.deleteFramebuffer(f);
      return new Uint32Array(raw.buffer);
    };
    run.dispose = () => { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); };
    return run;
  }
  // Each of `cases` is { label, ours, scale, source, replace?, ignoreAlpha?, pictures: [{ name, w, h, input (base64 RGBA) }] }: EmuShell's shader `ours` at `scale` against the
  // libretro shader `source` (the text of its .glsl) at the same size, on those pictures.  The report is that of __pfjsCheck.  With `chain` ([{ source, replace?, sx?, sy?, viewport? }],
  // see makeLibretroChain) instead of `source` the original is a preset of several passes.
  window.__libretroCheck = async function libretroCheck(rendererName, { cases } = {}) {
    const rend = await window.__raptor.makeRenderer(rendererName);
    if (!rend) return { error: `no ${rendererName} renderer here` };
    const bytes = (b64) => { const t = atob(b64), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
    const report = {};
    for (const c of cases) {
      const row = report[c.label] = newRow();
      let theirs;
      try { theirs = c.chain ? makeLibretroChain(c.chain, c.scale / (c.double || 1), !!c.exact) : makeLibretroRunner(c.source, c.scale, c.replace, c.linear); } catch (e) { row.error = String(e && e.message || e); continue; }
      for (const p of c.pictures) {
        try {
          const input = bytes(p.input), px = new Uint32Array(input.buffer);
          const mine = await rend.scaleRaw(px, p.w, p.h, c.ours, c.scale);
          let ref = theirs(px, p.w, p.h);
          if (c.double) {                                  // the reference is made at scale / double and every pixel of it drawn double x double
            const d = c.double, sw = p.w * c.scale / d, sh = p.h * c.scale / d, big = new Uint32Array(sw * d * sh * d);
            for (let y = 0; y < sh * d; y++) for (let x = 0; x < sw * d; x++) big[y * sw * d + x] = ref[Math.floor(y / d) * sw + Math.floor(x / d)];
            ref = big;
          }
          tally(row, mine, ref, { name: p.name, w: p.w, scale: c.scale, ignoreAlpha: c.ignoreAlpha });
        } catch (e) { row.error = String(e && e.message || e); break; }
      }
      theirs.dispose();
    }
    if (rend.dispose) rend.dispose();
    return report;
  };

  // The screen effects (web/effect-shaders.js) against another implementation of the same look.  Each of `cases` is { label, effect, ow, oh, input, theirs?, libretro?, ignoreAlpha?, skip? }:
  // the renderer draws the 320x200 picture `input` (base64 RGBA) through the effect at ow x oh pixels, and the result is compared with `theirs` (base64 RGBA of ow x oh) or with a
  // libretro shader run in WebGL 2 at that size (libretro: { source, replace?, linear?, scale }: it makes 320*scale x 200*scale, which is ow x oh).  The report is that of __pfjsCheck.
  window.__pfjsEffectCheck = async function pfjsEffectCheck(rendererName, { cases } = {}) {
    const rend = await window.__raptor.makeRenderer(rendererName);
    if (!rend) return { error: `no ${rendererName} renderer here` };
    if (!rend.effects.includes(cases[0].effect) && cases.some((c) => !rend.effects.includes(c.effect))) return { error: `effects here: ${rend.effects.join(' ')}` };
    const bytes = (b64) => { const t = atob(b64), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
    const report = {};
    for (const c of cases) {
      const row = report[c.label] || (report[c.label] = newRow());
      try {
        const input = bytes(c.input), px = new Uint32Array(input.buffer);
        rend.setPicture(px);
        rend.draw({ cw: W, ch: H, algo: '', scale: 0, top: 'src', smooth: false, draws: [{ mode: 0, tex: 'pic', dst: [0, 0, W, H], src: [0, 0, 1, 1] }], effect: { name: c.effect, lw: W, lh: H, ow: c.ow, oh: c.oh } });
        const mine = await rend.readCanvas();
        let theirs;
        if (c.libretro) { const run = makeLibretroRunner(c.libretro.source, c.libretro.scale, c.libretro.replace, c.libretro.linear, true); theirs = run(px, W, H); run.dispose(); } else theirs = bytes(c.theirs);
        tally(row, mine, theirs, { name: c.name, w: c.ow, scale: 1, ignoreAlpha: c.ignoreAlpha !== false, skip: c.skip });
      } catch (e) { row.error = String(e && e.message || e); }
    }
    if (rend.dispose) rend.dispose();
    return report;
  };
})();

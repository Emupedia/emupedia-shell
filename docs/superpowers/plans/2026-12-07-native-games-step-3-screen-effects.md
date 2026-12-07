# Native games, step 3: screen effects, picture size and brightness. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A game that draws its own canvas (Half-Life first) gets the 19 screen effects, a Picture size (Full, Half, Third, Quarter of the window) and a Brightness slider from the game bar, and the cost of an effect is measured against the spec's bar.

**Architecture:** `createCanvasShell` adds three model controls (`picturesize`, `effect`, `brightness`, made by a new `web/canvas-video.js`) that the existing bar already knows how to show. A new `web/display.js`, imported only when an effect is chosen, copies the game's canvas into a WebGL2 canvas of the shell each frame and draws the effect with `glslEffect` of `effect-shaders.js`. A game that gives `picture: { size(width, height) }` gets the Picture size row; the shell calls it (Half-Life: the engine's `width` and `height` cvars) and again after every change of the frame's box.

**Tech Stack:** plain ES modules, WebGL2, Chrome over the DevTools protocol (`tools/lib/chrome.mjs`), `node` scripts that print `ok`/`FAIL` lines.

**Spec:** `docs/superpowers/specs/2026-12-07-step-3-screen-effects-design.md` (what this plan implements; it extends step 3 of `2026-12-07-games-with-their-own-canvas-design.md`).

## Global Constraints

- Shell (`emupedia-shell.git`, branch `main`) and Half-Life (`emupedia-game-half-life1.git`, branch `wasm-port`): work on those branches, commit small, author Emupedia-Bot (already configured), every message ends with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Nothing is pushed.
- The shell is plain ES modules with no dependency and no build step; Half-Life takes it as the submodule `wasm/shell` and `node wasm/pack-web.mjs` packs it into `docs/shell/`.
- No absolute local paths in anything committed (relative paths or arguments only). Routine tests are self-contained: no game data, no other repository. A check that needs the game or another checkout is a one-time script and says so in its header.
- Raptor shows no regression. After every task that edits `web/bar.js`, `web/dom.js`, `web/core.js` or `web/style.css`, from the shell repo: `node tools/raptor-reference.mjs --site=../emupedia-game-raptor.git/docs --shell=web --out=build/x.json` and then `node tools/raptor-reference.mjs --compare build/raptor-a.json build/x.json` must print "the same"; `node tools/stage-check.mjs` (its check "the picture kind is as it was") must pass.
- Effects off and Full size cost nothing: no display canvas, no copy, no filter, no command to the engine.
- The 19 effects are `EFFECT_NAMES` of `web/effect-shaders.js`. Labels (no "(GPU renderers)"): CRT, Flat CRT, zfast CRT, Dot mask, Phosphor, TV, TV (interlaced) [group CRT]; LCD, Monochrome LCD, Bevel, Retro, Bead, Dot matrix [group LCD and handhelds]; Grey, Game Boy green, Super Game Boy [group Colour]; Neon, Emboss, Kuwahara [group Image]. The effects that draw cells (every one of the CRT and LCD and handhelds groups) end their help with exactly: `At Full size a cell of the picture is one screen pixel and this shows little; a smaller Picture size shows it.` The Colour and Image effects have no such sentence.
- Defaults: Picture size Full (`1`), effect `off`, brightness `100` (min 50, max 200, step 5). Saved with the shell's other choices as `core.prefs` keys `picturesize`, `effect`, `brightness`; a saved value that is not one of the choices is the default.
- Subagents, if any, run on Sonnet or smaller.

## Review Focus

Input classes and failure modes the spec implies; each has a test in the task that owns the code.
1. The game's canvas is 0x0 (the engine's size before it starts) or changes size while an effect is on: no error, no draw at 0x0, the display follows the new size (Task 3).
2. The display's WebGL context is lost and restored: the effect comes back (Task 3).
3. The frame's box or the device pixel ratio changes (window resize, fullscreen, 1.5 ratio): the display is resized in device pixels and `picture.size` gets the new numbers after the change, and only while a size was asked for (Task 4).
4. Saved choices that are not valid (`effect: 'bogus'`, `picturesize: '7'`, `brightness: 'abc'`): the defaults, no exception (Tasks 1 and 4).
5. With an effect on, the game still gets the keyboard and the pointer: the display is no event target (`elementFromPoint` finds the game's canvas) and the game's canvas can still take the focus (Task 3).

---

### Task 1: The picture size calculation

**Files:**
- Create: `web/picture-size.js`
- Test: `tools/picture-size-test.mjs`

**Interfaces:**
- Produces: `PICTURE_DIVISORS` = `[1, 2, 3, 4]`; `divisorOf(value: any): number` (a saved or given value, a number or a string, that is one of the divisors, else `1`); `pictureSize({ width, height, dpr = 1, divisor = 1 }): { width: number, height: number }` where `width` and `height` are the frame's CSS box and the result is `Math.max(1, Math.round(width * dpr / divisor))` for each (integers, at least 1; the shape of the box is kept up to rounding).

- [ ] **Step 1: Write the failing test** `tools/picture-size-test.mjs` (plain `node`, `assert/strict`, the `ok`/`FAIL` printing of `tools/gamekeys-test.mjs`): `pictureSize({ width: 1920, height: 1080, divisor: 3 })` is `{ 640, 360 }`; with `dpr: 1.5` and divisor 2, a 1264x625 box gives `{ 948, 469 }` (468.75 rounds up); divisor 4 on a 2560x1080 box gives `{ 640, 270 }`; a 1x1 box with divisor 4 gives `{ 1, 1 }`; the default divisor is 1 and `dpr` 1. `divisorOf('3')` is 3, `divisorOf(2)` is 2, `divisorOf('7')`, `divisorOf('abc')`, `divisorOf(undefined)`, `divisorOf(0)` are 1.
- [ ] **Step 2: Run** `node tools/picture-size-test.mjs`. Expected: FAIL, the module is not found.
- [ ] **Step 3: Implement** `web/picture-size.js` as in Interfaces.
- [ ] **Step 4: Run** the test. Expected: all pass, `N passed`.
- [ ] **Step 5: Commit** `Picture size: the size a game is asked to draw at, from the frame's box and a divisor` (files: both).

---

### Task 2: The model controls, their texts and the bar's rows

**Files:**
- Create: `web/canvas-video.js`, `tools/canvas-video-test.mjs`
- Modify: `web/canvas-shell.js` (the stage model, the `picture` option), `web/bar.js` (four small edits, below), `web/style.css` (the brightness rule), `tools/stage-check.mjs`

**Interfaces:**
- Consumes: `EFFECT_NAMES` (`web/effect-shaders.js`), `PICTURE_DIVISORS` (Task 1).
- Produces in `web/canvas-video.js`: `EFFECT_CHOICES: Array<{ value, label, group, help, cells }>` (the 19, in the order of the groups in Global Constraints; `help` is one or two sentences about what the effect does to the picture, taken from the first sentence of its help in `web/dom.js` with the sentences about the Scaler, Scanlines and renderers left out, plus the cells sentence for `cells: true`); `effectOf(value): string` (a saved value that is `off` or one of the 19, else `off`); `canvasVideoModel({ picture: boolean }): string`, HTML for `options.stage.model`: when `picture` is true a `<label class="pick" title="...">` with `<span>Picture size</span>` and `<select id="picturesize" aria-label="Picture size">` of four options (values `1`..`4`; texts Full, Half, Third, Quarter; each `data-help` says what it does and, for Half to Quarter, that a cell of an effect is 2, 3, 4 screen pixels); then the `<label class="pick">` with `<span>Screen effect</span>` and `<select id="effect" aria-label="Screen effect">` with `off` (text Off) and the 19 in four `<optgroup label=... data-family>`; then `<input id="brightness" type="range" min="50" max="200" step="5" value="100" data-default="100" aria-label="Brightness" title="...">`. The title and help texts never mention a scaler, a renderer, scanlines or "GPU".
- Produces in `web/canvas-shell.js`: `options.picture: { size(width: number, height: number): void }` (optional); `createCanvasShell` passes `canvasVideoModel({ picture: !!options.picture })` after the volumes' model in the stage model, and throws `Error('options.picture.size must be a function')` for a `picture` without a function `size`.
- The four edits of `web/bar.js` (all Raptor-neutral because Raptor has no `#picturesize`, and its `#brightness` has no `data-default`): the `hasVideo` list gains `'picturesize'`; the names loop of `describeVideo` becomes `['picturesize', 'renderer', 'smooth', 'shape', 'scale', 'scaling']`; the Brightness row's default is `Number(bright.dataset.default) || 115`; `effectsRow` uses `helpOf(fx)` as its help when there is no `scan` control (its present text stays for Raptor).
- Style: `.frame.bright .game-canvas, .frame.bright .display { filter: brightness(var(--bright)); }` next to the existing rule.

- [ ] **Step 1: Write the failing tests.** `tools/canvas-video-test.mjs`: the values of `EFFECT_CHOICES` are exactly `EFFECT_NAMES`, each with a label and a help; `cells` is true for exactly the CRT and LCD and handhelds groups and those helps end with the sentence of Global Constraints, the others do not contain "At Full size"; no help or label matches `/scaler|renderer|scanline|GPU/i`; `effectOf('crt')` is `crt`, `effectOf('bogus')` and `effectOf(null)` are `off`; `canvasVideoModel({ picture: true })` contains `id="picturesize"`, `id="effect"` and `id="brightness"` once each, 20 `<option value="` of the effect select, `data-default="100"`; with `picture: false` it has no `picturesize`. In `tools/stage-check.mjs`: a check that a canvas shell made with a `picture` has, in the Video section, the rows `Picture size`, `Effects`, `Brightness` in that order (read with the existing `ROWS`, `open('Video')`), and without `picture` the rows `Effects`, `Brightness`; a check that `createCanvasShell` with `picture: {}` throws the message above; the existing check "the canvas kind has no picture, scaler or input controls" must still pass unchanged (the new controls come through `options.stage.model`, not through `MODEL_CANVAS`).
- [ ] **Step 2: Run** `node tools/canvas-video-test.mjs` and `node tools/stage-check.mjs`. Expected: the new checks FAIL (module missing, rows absent), the rest pass.
- [ ] **Step 3: Implement** `web/canvas-video.js` (the table and the model; no binding yet), the `canvas-shell.js` option and model, the four `bar.js` edits, the style rule.
- [ ] **Step 4: Run** both scripts again. Expected: everything passes. Then the Raptor reference compare of Global Constraints. Expected: "the same".
- [ ] **Step 5: Commit** `Canvas video: the Picture size, Screen effect and Brightness controls of a canvas game, and their rows in the bar` (all files of the task).

---

### Task 3: The display canvas and the effect

**Files:**
- Create: `web/display.js`
- Modify: `web/style.css` (the display's rules), `tools/stage-check.mjs`

**Interfaces:**
- Consumes: `glslEffect(name: string, es3: true): string` and `EFFECT_NAMES` (`web/effect-shaders.js`). The vertex shader is `'#version 300 es\nin vec2 aPos;\nvoid main() { gl_Position = vec4(aPos, 0.0, 1.0); }\n'` over one triangle `[-1,-1, 3,-1, -1,3]`; the fragment shader's uniforms are `uTex` (unit 0), `uOut` (the display's size in pixels), `uLogical` (the cells), `uAvg` (0). The shader reads the frame bottom row first, so the texture is uploaded with `UNPACK_FLIP_Y_WEBGL` true, with nearest filtering and clamped edges.
- Produces: `createDisplay({ frame: HTMLElement, source: HTMLCanvasElement, onProblem?: (message: string) => void, keepBuffer?: boolean }): { show(name: string): void, hide(): void, readonly copies: number, destroy(): void }`. `show(name)` makes (once) a `<canvas class="display" aria-hidden="true">` right after `source` in `frame`, adds the class `effect` to `frame`, and starts a loop on `requestAnimationFrame` that, every frame and after the game's own draw, skips when `source.width` or `source.height` is 0, else uploads `source` (`texImage2D` with the canvas, or `texSubImage2D` when its size has not changed), sets `uLogical` to the source's size and `uOut` to the display's size, draws, and counts the frame in `copies`. The display's size is the frame's box times `devicePixelRatio`, rounded, kept up to date by a `ResizeObserver` on `frame`. `hide()` cancels the loop, removes the class `effect`, hides the display canvas and copies nothing. `onProblem` is told when WebGL2 is missing or the effect does not compile (the display then shows nothing and the loop is stopped). A lost context is prevented from being final (`webglcontextlost` calls `preventDefault`, `webglcontextrestored` makes the program and texture again). `keepBuffer: true` creates the context with `preserveDrawingBuffer: true` (for tests).
- Style: `.frame > canvas.display { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; image-rendering: pixelated; }` below the bar in stacking order; `.frame.effect > canvas.game-canvas { opacity: 0; }` (opacity, not visibility: the game's canvas keeps the focus and the pointer lock).

- [ ] **Step 1: Write the failing checks** in `tools/stage-check.mjs`, on the existing check page: a synthetic game first (`SYNTH`: a WebGL2 context on `#g` with `{ alpha: false, preserveDrawingBuffer: false }` and a `requestAnimationFrame` loop that, each frame, fills the left half red and the right half blue with the scissor test, started before anything of the shell), then `createDisplay({ frame, source: g, keepBuffer: true })`. Checks (each with its own `fresh()`): (a) after `show('grayscale')` and a few frames the display's left pixel has equal red, green and blue and is not black, the right pixel too and differs from the left (not blank: the copy ran in the game's frame); (b) `hide()` stops `copies` from growing, removes the class `effect` and an install of a counter on `WebGL2RenderingContext.prototype.texImage2D` sees no call from a page that never called `show`; (c) a source of 0x0 gives no page error in the console log and `copies` 0, and after setting it to 64x48 the display draws; (d) changing the source's size to 320x240 while on keeps `copies` growing and the display non-blank; (e) `WEBGL_lose_context.loseContext()` then `restoreContext()` on the display canvas, and a few frames later it is non-blank again; (f) with an effect on, `document.elementFromPoint` at the middle of the frame is the game's canvas, and `g.focus()` makes it the active element; (g) `onProblem` is called, and no exception reaches the page, for an effect name that is not in `EFFECT_NAMES`; (h) with `dpr` emulated at 1.5 (`Emulation.setDeviceMetricsOverride`) the display's `width` is the frame's width times 1.5, rounded.
- [ ] **Step 2: Run** `node tools/stage-check.mjs`. Expected: the new checks FAIL (module missing).
- [ ] **Step 3: Implement** `web/display.js` and the style rules.
- [ ] **Step 4: Run** `node tools/stage-check.mjs`. Expected: all pass. Raptor compare: "the same".
- [ ] **Step 5: Commit** `Display: a canvas of the shell that draws a screen effect over the game's own canvas`.

---

### Task 4: Binding the controls: effect, brightness, picture size

**Files:**
- Modify: `web/canvas-video.js` (add the binding), `web/canvas-shell.js`, `tools/stage-check.mjs`, `tools/canvas-video-test.mjs`

**Interfaces:**
- Consumes: `createDisplay` (Task 3, imported with `import('./display.js')` the first time an effect other than `off` is chosen), `pictureSize` and `divisorOf` (Task 1), `effectOf` (Task 2).
- Produces: `bindCanvasVideo(core, { picture, load = () => import('./display.js'), debounce = 100 }): { apply(): void, readonly display: object | null }`. It sets `#effect`, `#picturesize` and `#brightness` from `core.prefs` (validated by `effectOf`, `divisorOf`, and a number in 50..200 else 100); on `change` of `#effect` it saves the choice and shows or hides the display (a failed load or `onProblem` toasts `Screen effect: <message>`, sets the select and the saved choice back to `off`); on `input` of `#brightness` it saves the value, sets `--bright` on `core.el.frame` to the value over 100 and toggles the class `bright` (off at 100); on `change` of `#picturesize` it saves the choice and applies the size. `apply()` is what the page calls once the game is up: it asks the game for the size (`picture.size(width, height)` with `pictureSize` of `core.el.frame`'s `clientWidth` and `clientHeight`, `devicePixelRatio` and the divisor) only if the divisor is not 1 or a size was asked for before (then Full is an explicit full size), and from then on a `ResizeObserver` on the frame asks again after `debounce` ms of quiet. With no `picture` the picture-size parts do nothing. `createCanvasShell` returns `picture: { apply }` (a no-op without `picture`), after the page has the stage.

- [ ] **Step 1: Write the failing checks** in `tools/stage-check.mjs` (a canvas shell made with `picture: { size }` recording calls; `debounce` is not an option of the shell, so the checks wait 400 ms): (a) before `apply()` nothing is asked; after it with Full and no earlier ask, still nothing; (b) choosing Third in the panel's Picture size list asks once with `pictureSize` of the frame's box (read the box in the page and compute) and saves `t.picturesize` as `3` in `localStorage`; (c) after that, setting a width on `#frame` (`style.width`) asks again with the new numbers after the quiet time, and not once per resize event for ten events in a row (one ask); (d) choosing Full again asks with the frame's box times the ratio (the explicit full size); (e) a saved `picturesize` of `'7'` starts as Full and asks nothing, a saved `effect` of `bogus` starts as Off, a saved `brightness` of `abc` as 100, none throws; (f) choosing an effect in the panel loads the display (the class `effect` on the frame), choosing Off removes it, and a saved effect shows from the start once `apply()` has run or the shell started; (g) brightness 130 sets `--bright` to `1.3` and the class `bright`, 100 removes the class; (h) with `dpr` emulated at 1.5 the ask is the box times 1.5 divided by the divisor, rounded. In `tools/canvas-video-test.mjs`: `brightnessOf(value: any): number` (a new export of `web/canvas-video.js`) is the number for `50`, `'115'` and `200`, and 100 for `'abc'`, `49`, `201`, `null` and `undefined`.
- [ ] **Step 2: Run** `node tools/stage-check.mjs`. Expected: the new checks FAIL.
- [ ] **Step 3: Implement** `bindCanvasVideo` and its use in `createCanvasShell` (it runs when the shell is made, so a saved effect shows as soon as the stage does).
- [ ] **Step 4: Run** `node tools/stage-check.mjs` and `node tools/canvas-video-test.mjs`. Expected: all pass. Raptor compare: "the same". Also run every other shell script that was green (`tools/volumes-test.mjs`, `native-test.mjs`, `page-test.mjs`, `gamekeys-test.mjs`, `sdl-audio-test.mjs`, `sdl-pointer-test.mjs`, `sdl-fullscreen-test.mjs`, `pointer-test.mjs`, `picture-size-test.mjs`).
- [ ] **Step 5: Commit** `Canvas video: the effect, the brightness and the picture size act on the game`.

---

### Task 5: Half-Life gives the shell its picture size

**Files (Half-Life repository):**
- Modify: `wasm/web/shell-config.js`, `wasm/web/app.js`, `wasm/test/shell-config.test.mjs`, `wasm/shell` (submodule), `docs/` (repacked)

**Interfaces:**
- Consumes: `picture` of `createCanvasShell` (Task 4), `shell.picture.apply()`.
- Produces: `halfLifeShell({...}).picture` = `{ size(width, height) }` that sends `width <width>` and then `height <height>` through `engine.command`.

- [ ] **Step 1: Write the failing test** in `wasm/test/shell-config.test.mjs`: with a recording `engine`, `halfLifeShell({ canvas, engine }).picture.size(640, 360)` makes the commands `['width 640', 'height 360']` in that order.
- [ ] **Step 2: Run** `node --test "wasm/test/shell-config.test.mjs"` from the Half-Life repo. Expected: FAIL (`picture` is undefined).
- [ ] **Step 3: Implement** `picture` in `shell-config.js`; in `app.js` call `shell.picture.apply()` right after `keys.start(lists)`. Move the submodule to the shell's local `main` (`git -C wasm/shell checkout <the commit of Task 4>`), run `node wasm/pack-web.mjs`.
- [ ] **Step 4 (check on the real engine, a throwaway script in the scratchpad that is not committed, as the spike was):** serve with `node wasm/serve.mjs --port=8136`, start Hazard Course in headless Chrome, choose Third and CRT through the panel's selects, and read: the canvas is the frame's box divided by 3 (rounded), the page is not blank (a screenshot), the frame rate counter shows a number; window resize makes the canvas the new box divided by 3 again; choosing Full gives the frame's box. Expected: all as stated. Also click in the game's menu at Third and see that the highlighted item is the one under the pointer (a synthetic `Input.dispatchMouseEvent` and a screenshot); write the result in the ledger as a finding either way.
- [ ] **Step 5: Run** `node --test "wasm/test/*.test.mjs"`. Expected: all pass (146 and the new one).
- [ ] **Step 6: Commit** `Half-Life: the shell can ask the engine for a smaller picture` (the three files, the submodule, `docs/`).

---

### Task 6: Measuring the bar (one-time)

**Files (Half-Life repository):**
- Create: `wasm/bench-effects.mjs`

**Interfaces:**
- Consumes: `createServer` of `wasm/serve.mjs`, `launchChrome` of `wasm/shell/tools/lib/chrome.mjs` (headless false, `--window-position=-32000,0`, `--window-size=1920,1080`, `--force-device-scale-factor=1`).
- Produces: `node wasm/bench-effects.mjs --data=<the emupedia-data-halflife1 folder> [--seconds=20] [--out=<json>]`; prints for the condition "no effect" and for each of the 19 effects at Full size, then for a few (`crt`, `dotmask`, `lcd`) at Half and Third: the average frames a second and the 95th-percentile frame time in ms (from the differences of `requestAnimationFrame` timestamps), the ratio of that percentile to the "no effect" one, and `PASS` or `MISS` per the bar (ratio at most 1.15 and average at least 60). Its header says it is a one-time measurement that needs the game data and a Chrome with a GPU, and takes the data folder as an argument.

- [ ] **Step 1: Write** the script: start the server with `docs` and `--data`; launch Chrome; open the page; start Hazard Course from the menu; wait until the shell's frame counter shows a rate; for each condition set the controls through the page's own selects (`#effect`, `#picturesize`) with a `change` event, wait 3 s, record `--seconds` of frame times, drop the first 5%; leave the game idle at its start position; print and, with `--out`, write JSON.
- [ ] **Step 2: Run** it on the owner's machine with the data folder: `node wasm/bench-effects.mjs --data=../emupedia-data-halflife1.git --out=<scratchpad>/bench.json`. Expected: a table. If any of the 19 at Full size says MISS, or the average is under 60 with an effect on: **stop**, do not tune anything, and report the numbers to the owner (the spec: a miss stops the step; the in-engine pass is a new decision). First try the other copy methods only as measurements: `texSubImage2D` against `texImage2D`, and a source context created with `preserveDrawingBuffer: true` through the SDL kit (a throwaway edit, reverted), and report those too.
- [ ] **Step 3: Commit** `Half-Life: one-time measurement of the screen effects against the frame-time bar` (the script only).

---

### Task 7: Documentation and the last runs

**Files:**
- Modify: shell `README.md` (a section on `picture` and the effects of a canvas game, next to the `keys` provider's), Half-Life `wasm/recipe/README.md` is untouched

- [ ] **Step 1:** Document in the shell's `README.md`: the `picture` option (`size(width, height)`, when it is called, that the game's own size command must take both numbers, that the shell re-asks after a resize), that every canvas game gets Screen effect and Brightness, the one-frame copy and why the game's canvas is hidden with opacity, and the defaults.
- [ ] **Step 2:** Run every shell script of Task 4 Step 4, the Raptor reference compare, and `node --test "wasm/test/*.test.mjs"` in the Half-Life repo. Expected: all pass, "the same".
- [ ] **Step 3: Commit** `README: the picture option and the screen effects of a canvas game` (shell). Then in Half-Life move the submodule to that commit, `node wasm/pack-web.mjs`, and commit `Half-Life: the shell with its documentation` only if `docs/shell/` changed.

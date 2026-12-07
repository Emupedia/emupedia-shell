# EmuShell for games with their own canvas, step 1: the architecture — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Half-Life 1's page runs inside EmuShell with the game bar, fullscreen, master volume and mute, separate sound-effects and music volumes, the "ask before closing" guard and the UI settings, with Raptor's page unchanged.

**Architecture:** A second entry point `createCanvasShell` (shell repo, `web/canvas-shell.js`) assembles the shell's existing stage, core, bar and page for a game that draws its own canvas and takes its own input, importing none of the scaler, renderer or DOS-input code. The settings panel already builds each row only when its hidden model control exists, so a smaller model gives a smaller panel. An SDL/Emscripten kit (`web/sdl/`) carries the browser fixes the Half-Life page wrote (wide sound buffers with a gain node, raw pointer lock, fullscreen on the shell's frame). The Half-Life repository takes the shell as a submodule and packs only the files the canvas entry imports.

**Tech Stack:** Plain ES modules (no build, no bundler, no new dependency); tests in the shell's own style (`node tools/<name>-test.mjs`, `node:assert`, fakes, no DOM library); browser checks with headless Chrome over CDP (Node 24's global `WebSocket`); Docker is not needed in this step.

**Spec:** `docs/superpowers/specs/2026-12-07-games-with-their-own-canvas-design.md` (this repository). Steps 2 to 4 of the spec (key rebinding, screen effects, data and the rest) get their own plans when step 1 has landed, because they use the interfaces this step makes.

## Global Constraints

- Raptor does not change: its page, settings rows, stored settings keys and console output come out the same (the check is Task 0 and is run again at the end of every shell task). `web/shell.js`, `web/video.js`, `web/input.js`, `web/touch.js` keep their exports and behaviour.
- No new dependency, no build step. Plain ES modules; the files are served as they are.
- Licence: new files carry no licence header of their own (the repository's GPL-2.0-or-later `LICENSE` applies, as for the rest); code taken from the Half-Life page (GPL-3.0-or-later engine fork, same author) keeps a one-line "from emupedia-game-half-life1 `wasm/web/<file>` at <commit>" note, as `zip.js` does.
- Commits: the repository's own habit: `Emupedia-Bot <admin@emupedia.net>` (already its git config), a descriptive subject, a body that says what and why, and the line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Half-Life: same identity (its own config). Never `-c user.name`.
- Nothing is pushed in this plan: a push needs the owner's yes at the time and the GitHub account switch (`gh auth switch -u ZaDarkSide`, `git -c credential.username=ZaDarkSide push`, switch back to `constantinescumircea`).
- Tests that start the game or the shell in a browser: own Chrome profile, `--mute-audio`, `requestPointerLock` replaced before any input, a port that is not 8123. They must not capture the owner's mouse or keyboard; real pointer lock, real Ctrl+W and real fullscreen are tried by the owner at the end.
- Wording in files: plain, short sentences (the repository's English style), no emoji.

## Review Focus

Things the tests below do not exercise and that are most likely to bite, each with the test that pins it in the task that owns the code:
1. Keys typed in the bar or the settings panel (arrows, Enter, Escape, letters in a text field) reach the engine through SDL's window listeners and move or shoot the player. Pinned in Task 4 (`keepBarEvents` and where it is registered) and Task 8 (in the browser: a keydown in the bar does not reach a `window` bubble listener, the way the engine's SDL listens).
2. After a click on a bar button the game stops getting the keyboard, because focus stays on the button. The shell calls `el.canvas.focus()`; the engine's canvas must be focusable. Pinned in Task 2 (`tabindex` on the game's canvas) and Task 8.
3. The game's canvas keeps its own size (the engine sets its width and height to the window's) while the stage's CSS sizes it: the picture must fill the window and not be stretched twice. Pinned in Task 2 (the CSS rule) and Task 11 (a check of the canvas's box).
4. A fullscreen request made by the engine for its canvas alone (its Video menu) takes the bar away. Pinned in Task 7.
5. The shell's "Capture mouse" button and the engine's own pointer lock fighting each other. The canvas stage has no such button, which Task 2 pins.

## File structure

Shell repository (`..\emupedia-shell.git`, branch `main`):
- Create `web/canvas-shell.js` (the entry point), `web/native.js` (frame counter, bar key isolation, gesture hook), `web/volumes.js` (model controls and sound rows from a list), `web/sdl/audio.js`, `web/sdl/pointer.js`, `web/sdl/fullscreen.js`, `web/sdl/index.js`.
- Modify `web/dom.js` (the stage and the model by kind), `web/core.js` (the canvas), `web/bar.js` (empty sections, promise-tolerant data), `web/page.js` (`fullscreenKeys`), `web/style.css` (the game's canvas), `README.md`.
- Create `tools/raptor-reference.mjs`, `tools/stage-check.mjs`, `tools/lib/chrome.mjs`, and the node tests `tools/volumes-test.mjs`, `tools/native-test.mjs`, `tools/sdl-audio-test.mjs`, `tools/sdl-pointer-test.mjs`, `tools/sdl-fullscreen-test.mjs`.

Half-Life repository (`..\emupedia-game-half-life1.git`, branch `wasm-port`):
- Add the submodule `wasm/shell`. Modify `wasm/pack-web.mjs`, `wasm/web/index.html`, `wasm/web/app.js`, `wasm/web/style.css`, `wasm/web/engine.js` (exposes the engine), `wasm/README.md`. Remove `wasm/web/audio.js`, `wasm/web/mouse.js`, `wasm/web/keyboard.js` and their tests once the shell's kit replaces them (Task 11).
- Create `wasm/web/shell-config.js` (the shell's options for Half-Life), `wasm/test/shell-config.test.mjs`, `wasm/test/pack-shell.test.mjs`.

---

### Task 0: The Raptor reference

**Files:**
- Create: `tools/lib/chrome.mjs`, `tools/raptor-reference.mjs`

**Interfaces:**
- Produces: `tools/lib/chrome.mjs` exports `launchChrome({ port, profile, headless = 'new', args = [] })` giving `{ send(method, params), evaluate(expression), logs, close() }` (own profile, `--mute-audio`, `--autoplay-policy=no-user-gesture-required`, console messages collected in `logs`, `requestPointerLock` replaced by a function that resolves, installed with `Page.addScriptToEvaluateOnNewDocument`); and `serveFolder(folder, port)` giving `{ url, close() }` (a static server on 127.0.0.1 that serves `folder` and answers 404 outside it; `.wasm` as `application/wasm`, `.js` as `text/javascript`).
- Produces: `node tools/raptor-reference.mjs --site=<Raptor docs folder> [--shell=<folder of shell web files>] --out=<json>` writes `{ stageHtml, sections, storageKeys, console }`; `node tools/raptor-reference.mjs --compare <a.json> <b.json>` exits 1 and prints the differences when they are not equal.
- `sections` is `{ <section label>: [row labels and values in order] }` for the settings panel's first list and each section's list, read from the DOM of the open panel (row elements, their text) after clicking each entry.
- `--shell=<folder>`: the site is copied to a temporary folder first and its `shell/` replaced by this folder's files, so the working tree's `web/` can be run in Raptor's page without touching Raptor.

- [ ] **Step 1: Write the reference tool.** Raptor's page (`docs/index.html`) starts its loader, and the shareware game starts from a button. The tool serves the site, opens it, starts the shareware game, waits until `window.__raptor` (the page's test handle in `host.js`) reports a running game or 60 seconds pass, opens the settings panel and reads every section. Read `emupedia-game-raptor/wasm/web/host.js` and `index.html` for the exact button and the handle; the script must work against the built `docs/` of Raptor as it is.
- [ ] **Step 2: Run it twice on the unchanged site and compare.** Run: `node tools/raptor-reference.mjs --site=../emupedia-game-raptor.git/docs --out=build/raptor-a.json`, again to `build/raptor-b.json`, then `--compare build/raptor-a.json build/raptor-b.json`. Expected: no differences. If something differs between two identical runs (a timestamp, a random value), the tool normalises it away and says so in a comment; a reference that is not repeatable is not a reference.
- [ ] **Step 3: Run it with the working tree's shell.** `--shell=../emupedia-shell.git/web` against the same site, `--compare` with `build/raptor-a.json`. Expected: no differences (the tree is Raptor's pinned commit `ee7f54b` plus only the spec and plan files). Keep `build/raptor-a.json` as the reference for the later tasks (`build/` is git-ignored).
- [ ] **Step 4: Commit.** `git add tools/lib/chrome.mjs tools/raptor-reference.mjs`; message: "Tools: a Raptor reference, to show that a change of the shell leaves Raptor's page as it is".

### Task 1: Volume controls from a list

**Files:**
- Create: `web/volumes.js`, `tools/volumes-test.mjs`

**Interfaces:**
- Produces: `volumeControls(volumes)` → `{ model: string, sound(d, ui) }`. `volumes` is `[{ id, label, help, dflt (0..100), get(): number 0..100, set(v: number 0..100) }]`.
  - `model`: HTML for the settings model, one `<input id="vol-<id>" type="range" min="0" max="100" step="1" value="<dflt>" aria-label="<label> volume" title="<help>">` for each volume, with `&`, `<`, `>` and `"` escaped in label and help.
  - `sound(d, ui)`: for each volume, in order, pushes `ui.sliderRow(document.getElementById('vol-<id>'), label, dflt, { cls: 'mix', aria: '<label> volume' })` into `d` when that element exists (this is what Raptor's `menu.sound` does by hand).
  - The page keeps each control and the game in step: `bindVolumes(volumes, root = document)` adds an `input` listener to each control that calls `set(Number(value))` and sets the control to `get()` once, now.
- Consumes: the shell's existing `bar.menu.sound(d, ui)` and `stage.model` options.

- [ ] **Step 1: Write the failing test** `tools/volumes-test.mjs` with `node:assert` and a tiny fake `document` (`getElementById`, `querySelector`): `model` holds one input per volume with the right ids, value and escaped text; `sound` pushes rows in order through a fake `ui.sliderRow` that records its arguments and skips a volume whose element is missing; `bindVolumes` sets each control from `get()`, calls `set` with a number on `input`, and does nothing for a missing control.
- [ ] **Step 2: Run it and see it fail.** `node tools/volumes-test.mjs`. Expected: cannot find `web/volumes.js`.
- [ ] **Step 3: Implement** `volumeControls` and `bindVolumes` in `web/volumes.js`, the same shape as the other small modules (one comment on top saying what it is for, as `pointer.js` has).
- [ ] **Step 4: Run it again.** Expected: all assertions pass, output in the style of `tools/pointer-test.mjs` (one line per test).
- [ ] **Step 5: Commit.** "Volumes: the model controls and Sound rows of a game's own volumes, made from a list".

### Task 2: The stage by kind

**Files:**
- Modify: `web/dom.js`, `web/style.css`
- Create: `tools/stage-check.mjs`

**Interfaces:**
- Produces: `buildStage(mount, options)` takes `options.canvas` (an `HTMLCanvasElement`): when it is given the stage is the canvas kind. Everything else about the signature is unchanged.
- Canvas kind: the stage markup has no `#backdrop`, `#screen`, `#scanmask`, `#b-capture`, `#b-wide`, `#b-aspect`; the given canvas is appended to `#frame` in the place `#screen` had, with `tabindex="0"`, the class `game-canvas` and `aria-label` from `options.label`. The settings model holds only `#fpsshow`, `#barpos`, `#barcorner`, `#pick-import`, `#b-forget` (and the game's own `options.model`). Everything the DOS kind has now is unchanged byte for byte.
- `style.css` gets a rule so that `.frame > canvas.game-canvas` fills the frame (`display: block; width: 100%; height: 100%`), and nothing that exists changes.

- [ ] **Step 1: Make a snapshot of the DOS stage before touching anything.** In a throw-away script run in Chrome (via `tools/lib/chrome.mjs`): load `web/dom.js`, call `buildStage` into an empty `<main>` with `{ label: 'x', model: '', about: '' }`, and save `section#stage` `outerHTML` to `build/stage-indexed.html`. This is the reference that the DOS kind must still produce.
- [ ] **Step 2: Write the failing check** `tools/stage-check.mjs` (browser, CDP): (a) the DOS kind's `outerHTML` equals `build/stage-indexed.html`; (b) with `{ canvas }` the ids present in the stage are exactly the DOS ids minus the six above and minus every model control not in the canvas list, the canvas is inside `#frame`, has `tabindex="0"`, the class and the label; (c) `getComputedStyle(canvas)` inside a 800x600 frame gives width 800 and height 600 (with the stylesheet linked).
- [ ] **Step 3: Run it and see (b) and (c) fail.** `node tools/stage-check.mjs`. Expected: failures naming the missing canvas kind.
- [ ] **Step 4: Implement.** Split `MODEL` into the part every game gets (`fpsshow`, `barpos`, `barcorner`, `pick-import`, `b-forget`) and the picture and input part (everything else), keep the DOS string equal to their concatenation in the same order; split `STAGE` the same way for the six elements. Add the `style.css` rule.
- [ ] **Step 5: Run the check.** Expected: (a), (b), (c) pass.
- [ ] **Step 6: The Raptor reference.** Run `node tools/raptor-reference.mjs --site=<Raptor docs> --shell=<web> --out=build/raptor-c.json` and `--compare build/raptor-a.json build/raptor-c.json`. Expected: no differences.
- [ ] **Step 7: Commit.** "Stage: a kind for a game that draws its own canvas, with a model of the settings that fit it".

### Task 3: The core takes the game's canvas

**Files:**
- Modify: `web/core.js`

**Interfaces:**
- Produces: `createCore({ id, canvas })`: `el.canvas` is `canvas` when it is given, else `#screen` as now. A missing element in `el` is `null` (as `document.querySelector` gives); nothing else changes.

- [ ] **Step 1: Extend `tools/stage-check.mjs`** with: after `buildStage` with a canvas, `createCore({ id: 't', canvas })` has `el.canvas === canvas`, `el.frame` and `el.full` set, and `el.scaling`, `el.capture`, `el.wide` null; without `canvas` the result is as before. Run: it fails on the first assertion.
- [ ] **Step 2: Implement** the one-line change (`canvas: canvas || $('#screen')`). Run the check: passes.
- [ ] **Step 3: The Raptor reference** (as Task 2 Step 6, to `raptor-d.json`). Expected: no differences.
- [ ] **Step 4: Commit.** "Core: the canvas of the stage can be the game's own".

### Task 4: The native video and input

**Files:**
- Create: `web/native.js`, `tools/native-test.mjs`

**Interfaces:**
- Produces: `createNativeVideo(core)` → `{ attach(module), start(), stop(), relayout() }`. `start()` begins a `requestAnimationFrame` loop that counts frames and, once a second, writes the rate where `video.js` writes it: `core.el.stats.textContent` and `core.el.fps.textContent`, following the FPS counter choice (`#fpsshow`: `off`, `bar`, `tl`, `tr`, `bl`, `br`) exactly as `video.js` does (read how it does this and keep the same classes and texts). `stop()` ends the loop.
- Produces: `createNativeInput(core, { onGesture, target = window })` → `{ attach(module), start() }` (both do nothing). When it is made it registers `keydown` and `pointerdown` on `target` in the capture phase that call `onGesture` (first), and, on `core.el.stage` in the **bubble** phase, `keydown`, `keyup`, `keypress` and `mouseup` listeners that call `keepBarEvents(event)`, which calls `event.stopPropagation()` when `inBar(event)`. `inBar(event)` is exported: true when the event target is an `Element` inside `#bar`, `#b-mini` or `#bar-panel`, or an `HTMLInputElement`/`HTMLSelectElement`/`HTMLTextAreaElement`.
- Why bubble on the stage (found by recording what the engine registers when it starts, 2026-12-07): the Half-Life engine's SDL listens for `keydown`, `keyup` and `keypress` on `window` and for `mouseup` on `document`, all in the bubble phase, and for `mousemove`, `mousedown` and `wheel` on the canvas (a sibling of the bar, so the bar's clicks never reach it). A `stopImmediatePropagation` in the window's capture phase would also stop the bar's own handlers, which sit on the elements; a `stopPropagation` on the stage, after those handlers and before window, stops only the game's copy. The bar's key capture for remapping (`bar.js`, window capture with `stopImmediatePropagation`) is unaffected.
- The listeners are registered when `createCanvasShell` is called, which is before the game's module exists, so the gesture listener is first on `window`.

- [ ] **Step 1: Write the failing test** `tools/native-test.mjs`: `inBar` with fake elements (a plain object with `closest` and a constructor check through a small `globalThis.Element` / `HTMLInputElement` stub, as `pointer-test.mjs` stubs): true inside the bar, in the panel, in an input; false for the canvas. A fake `window` (an `EventTarget`) with `createNativeInput(core, ...)`'s listeners installed first and a later listener of the engine's kind: a `keydown` whose target is in the bar does not reach the later listener; one on the canvas does; `onGesture` is called for both. A fake `requestAnimationFrame` that the test runs by hand: after 60 frames in one fake second `core.el.stats.textContent` holds `60`.
- [ ] **Step 2: Run it and see it fail**, `node tools/native-test.mjs`.
- [ ] **Step 3: Implement** `web/native.js`. Read `video.js`'s frame counter first (search for `fpsshow`) and keep the same output.
- [ ] **Step 4: Run the test.** Expected: passes.
- [ ] **Step 5: Commit.** "Native: the frame counter, and the bar's own keys kept away from a game that reads the keyboard itself".

### Task 5: The bar for a smaller model

**Files:**
- Modify: `web/bar.js`
- Modify: `tools/stage-check.mjs` (a bar check)

**Interfaces:**
- Produces: in `describe()` (the first list of the settings panel): the Video entry is built only when `sel('scaling') || sel('renderer') || sel('effect') || sel('scan') || sel('brightness')` exists; the Controls entry only when `sel('control') || sel('touchmode') || KEY_ACTIONS.length || MOUSE_BUTTONS.length || sel('b-autocapture')`; How to play only when `KEY_ACTIONS.length || MOUSE_BUTTONS.length || menu.howTo`. The DOS kind has all of these, so its list is unchanged.
- Produces: `exportData()` and `readImport()` await `data.files()` and `data.read(...)`, so a game's data object may answer with a promise (a synchronous answer works as before). `importPicked` already awaits `data.apply`.

- [ ] **Step 1: Write the failing check.** In `tools/stage-check.mjs`: build a canvas-kind stage and `createBar(createCore(...), { menu: { sound }, data: { available: () => true, files: async () => [{ name: 'a', bytes: new Uint8Array(1) }] } })`, open the panel (click `#b-settings`) and read the first list: the entries are, in order, Sound, User Interface, About (no Video, no Controls, no How to play, no Game as no `menu.game`); open Sound: Master, then the volumes' rows; open User Interface: FPS counter, UI Scale, Vertical volume slider, Minimal game bar, Minimal bar corner, Bar position, Keep game bar visible, Ask before closing the page, Export data, Import data…, Forget data (the actual rows and order are what `describeInterface` and `dataRows` give for those controls: read them and write the expected list from the code, not from this sentence). Click Export data with the async `files` and see a download start (intercept `URL.createObjectURL`). Run: fails on the section list.
- [ ] **Step 2: Implement** the three conditions and the two `await`s.
- [ ] **Step 3: Run the check.** Expected: passes. The Raptor reference (`raptor-e.json`) shows no differences.
- [ ] **Step 4: Commit.** "Bar: sections a game has nothing for are left out, and a game's data may be read asynchronously".

### Task 6: Fullscreen keys by game

**Files:**
- Modify: `web/page.js`, `web/shell.js` (pass the option through unchanged: `createPage(core, video, { forget, fullscreenKeys })`)

**Interfaces:**
- Produces: `createPage(core, video, { forget, fullscreenKeys = ['Escape'] })`: the fullscreen button locks `fullscreenKeys` instead of the constant `['Escape']`, and a fullscreen exit unlocks as now.

- [ ] **Step 1: Failing test** in a new `tools/page-test.mjs` (node, fakes): a fake `core` with `el` entries as `EventTarget`s, a fake `document` whose `fullscreenElement` follows `requestFullscreen`, a fake `navigator.keyboard` recording `lock`: `fullscreenKeys` defaults to `['Escape']`; `['Escape', 'KeyW', 'KeyT', 'KeyN']` is passed on as given. Fails first (the constant).
- [ ] **Step 2: Implement.** Run the test; the Raptor reference (`raptor-f.json`) shows no differences.
- [ ] **Step 3: Commit.** "Page: the keys locked in fullscreen are the game's to choose".

### Task 7: The SDL kit

**Files:**
- Create: `web/sdl/audio.js`, `web/sdl/pointer.js`, `web/sdl/fullscreen.js`, `web/sdl/index.js`, `tools/sdl-audio-test.mjs`, `tools/sdl-pointer-test.mjs`, `tools/sdl-fullscreen-test.mjs`

**Interfaces:**
- `web/sdl/audio.js` exports `widenOutputBuffers(AudioContextClass, size = 2048)` (the Half-Life `wasm/web/audio.js` at its current commit, same behaviour and the same nine tests, rewritten as `node:assert` tests) and `createSdlAudio(AudioContextClass)` → `{ out, install() }`: `install()` calls `widenOutputBuffers` and wraps `createScriptProcessor` once more so that the node's connection to the destination goes through a `GainNode` the kit keeps; `out` is the object `shell.sound.attach` takes: `{ setVolume(v: 0..1), setMuted(b), unlock(), ctx }` with `ctx` the context that made the first processor (`null` before), `setVolume` and `setMuted` setting that gain (`gain.value = muted ? 0 : volume`), `unlock()` calling `ctx.resume()` when it is suspended. Volume and mute set before the context exists are applied when it does.
- `web/sdl/pointer.js` exports `requestRawMouseMovement(ElementClass)` (the Half-Life `wasm/web/mouse.js`, same behaviour and seven tests).
- `web/sdl/fullscreen.js` exports `redirectFullscreen(ElementClass, frame)`: wraps `ElementClass.prototype.requestFullscreen` once so that a request on an element that is `frame` itself or is not inside `frame` is passed through unchanged, and one on an element inside `frame` (the game's canvas) is made on `frame` instead, with the same options and answer.
- `web/sdl/index.js` exports `installSdlKit({ frame, AudioContextClass = AudioContext || webkitAudioContext, ElementClass = Element })` → `{ audio: out }`: calls the three installers and returns the audio `out`.

- [ ] **Step 1: Failing tests.** Port the two Half-Life test files (`wasm/test/audio.test.mjs`, `wasm/test/mouse.test.mjs`) into the shell's style under the new names, and add: for `createSdlAudio` (fake context class with `createScriptProcessor` returning a fake node whose `connect(destination)` is recorded, `createGain` returning a fake gain): after `install()` and one `createScriptProcessor(1024, 0, 2)` + `connect(destination)`, the node is connected to the gain and the gain to the destination; `out.setVolume(0.5)` gives `gain.value` 0.5; `setMuted(true)` gives 0 and unmuting 0.5; `setVolume` before any processor is applied to the gain when it is made; `out.ctx` is the context. For `redirectFullscreen`: a request on the canvas inside the frame calls the original on the frame with the same arguments; on the frame itself and on an element outside it, unchanged; installing twice wraps once.
- [ ] **Step 2: Run them and see them fail** (modules missing).
- [ ] **Step 3: Implement** the four files. In `widenOutputBuffers` and `requestRawMouseMovement` keep the code of the Half-Life files, with the one-line origin note.
- [ ] **Step 4: Run the tests.** Expected: all pass.
- [ ] **Step 5: Commit.** "SDL kit: wide sound buffers with a master gain, raw pointer lock and fullscreen on the shell's frame, for Emscripten and SDL2 games".

### Task 8: `createCanvasShell`

**Files:**
- Create: `web/canvas-shell.js`
- Modify: `tools/stage-check.mjs` (an assembled check)

**Interfaces:**
- Produces: `createCanvasShell(options)` → `{ core, store, bar, el, prefs, log, toast, sound, showEnd, storageProblem, running, show(), start(), stop(), kit }`, the same shape as `createShell`'s result where it applies. Options: `id`, `canvas` (required, the game's), `mount` (default `<main>`), `stage` (as `buildStage`: `label`, `model`, `about`, `soundHint`, `storageHint`, `texts`), `bar` (as `createBar`: `menu`, `texts`, `about`, `data`, `restart`), `forget`, `volumes` (optional; Task 1's list: its `model` is added to `stage.model` and its `sound` to `bar.menu.sound` after any the caller gave, and `bindVolumes` is called), `fullscreenKeys`, `sdl` (`true`: `installSdlKit` is called and `shell.sound.attach(kit.audio)` too).
- Imports only `store.js`, `dom.js`, `core.js`, `bar.js`, `page.js`, `native.js`, `volumes.js`, `sdl/index.js` and what those import (no `video.js`, `input.js`, `touch.js`, `scaler-*`, `gl-renderer.js`, `gpu-renderer.js`, `depixel-*`, `effect-shaders.js`, `hq*`, `lq*`).
- `start()`: native input `start()`, `core.running = true`, native video `start()`, `canvas.focus()`. `stop()`: `core.running = false`, native video `stop()`. `show()`: unhides the stage.
- Order, as in `createShell`: store, `buildStage`, core, bar, then native video and input (so the bar's keys and the gesture hook listen first), then page.

- [ ] **Step 1: Failing check** (browser, `tools/stage-check.mjs`): load `canvas-shell.js` in a page with `<main>` and a `<canvas id="g">`, call it with `{ id: 't', canvas, stage: { label: 'Game' }, volumes: [two], sdl: false }`, `show()`, `start()`: the stage is visible, the canvas is in `#frame` and focused, `shell.running` is true; clicking `#b-settings` and Sound shows Master and the two volume rows; moving a volume slider calls that volume's `set`; a `keydown` dispatched on a bar button does not reach a `window` listener registered after `createCanvasShell`, one on the canvas does; the network log shows no request for a `scaler-`, `video.js`, `input.js` or `gl-renderer.js` file (collect `Network.requestWillBeSent` URLs through CDP). Fails first (module missing).
- [ ] **Step 2: Implement** `web/canvas-shell.js`. Run the check: passes. The Raptor reference (`raptor-g.json`): no differences.
- [ ] **Step 3: Commit.** "Canvas shell: the shell's stage, bar and page for a game that draws its own canvas and reads its own input".

### Task 9: README

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Document** `createCanvasShell` after "Using it": when to use it instead of `createShell`, its options (the table of Task 8's interface), the SDL kit and what it changes in the page, and the limits (no scalers, no touch controls, no Capture mouse). Update the "Folders" table (`web/sdl/`, `web/native.js`, `web/volumes.js`, `web/canvas-shell.js`, `tools/` new files). Remove "Limits: the picture is 320x200" only for `createShell`: say it applies to it.
- [ ] **Step 2: Commit.** "README: createCanvasShell, the SDL kit and where each file is".

### Task 10: Half-Life takes the shell

**Files (Half-Life repository):**
- Create: submodule `wasm/shell`, `wasm/test/pack-shell.test.mjs`
- Modify: `wasm/pack-web.mjs`, `.gitmodules`

**Interfaces:**
- `pack-web.mjs` exports `SHELL_FILES`, the files of `wasm/shell/web` that the canvas entry needs, and writes them to `docs/shell/` (not the rest of `web/`). `shellClosure(entryPath)` (exported, used by the test) returns the transitive closure of the relative `import`s (static, `import … from './x.js'` and `export … from`) of a file, as paths relative to `web/`, plus the assets those modules name through `new URL('name', import.meta.url)` (`emupedia-logo.png`, and `style.css` and `keys/` as the page links them: add `style.css`, `emupedia-logo.png` and the `keys/` folder explicitly); `SHELL_FILES` is computed from it, so the list cannot drift.

- [ ] **Step 1: Add the submodule** at the shell's local path for now: `git submodule add ../emupedia-shell.git wasm/shell`, then `.gitmodules` keeps `url = https://github.com/Emupedia/emupedia-shell.git` (edit it: the local path is only for the first fetch, as the shell must be pushed before the Half-Life repository can name its commit; until then the submodule commit is the local one). Check out the shell's `main`.
- [ ] **Step 2: Failing test** `wasm/test/pack-shell.test.mjs`: `shellClosure('canvas-shell.js')` contains `bar.js`, `dom.js`, `core.js`, `page.js`, `native.js`, `volumes.js`, `sdl/index.js`, `store.js`, `ini.js`, `keymap.js`, `zip.js`, `prefs.js` (whatever `bar.js` imports: the test reads them from the files themselves, it does not list them) and contains none of `video.js`, `input.js`, `touch.js`, `gl-renderer.js`, `gpu-renderer.js`, `scaler-shaders.js`, `effect-shaders.js`, `depixel-worker.js`; `pack` writes `docs/shell/canvas-shell.js`, `docs/shell/style.css`, `docs/shell/emupedia-logo.png` and no `docs/shell/video.js` (use a fake shell folder with the real file names and tiny contents, the way the other pack tests use a fake build). Fails first.
- [ ] **Step 3: Implement** in `pack-web.mjs`; add the shell files to `published-files.md` rows (origin "wasm/shell at <commit>").
- [ ] **Step 4: Run** `node --test "wasm/test/*.test.mjs"`. Expected: all pass.
- [ ] **Step 5: Commit** (submodule, `.gitmodules`, pack, test): "Half-Life: the Emupedia shell as a submodule, and the files of it the page needs in docs/shell". The submodule's commit is a local one until the shell is pushed: the Half-Life repository must not be pushed before the shell is, or GitHub Pages cannot fetch the submodule and the build fails.

### Task 11: The Half-Life page in the shell

**Files (Half-Life repository):**
- Create: `wasm/web/shell-config.js`, `wasm/test/shell-config.test.mjs`
- Modify: `wasm/web/index.html`, `wasm/web/app.js`, `wasm/web/engine.js`, `wasm/web/style.css`, `wasm/README.md`
- Remove: `wasm/web/audio.js`, `wasm/web/mouse.js`, `wasm/web/keyboard.js`, `wasm/test/audio.test.mjs`, `wasm/test/mouse.test.mjs`, `wasm/test/keyboard.test.mjs`

**Interfaces:**
- `shell-config.js` exports `halfLifeShell({ canvas, engine })` → the options of `createCanvasShell`: `id: 'half-life'`, `canvas`, `stage: { label: 'Half-Life', about: <section data-about="game">…</section> with the game's title and a short text>`, `volumes: [{ id: 'sfx', label: 'Sound effects', help, dflt: 70, get, set }, { id: 'music', label: 'Music', help, dflt: 100, get, set }]` where `set(v)` runs `engine.command('volume ' + (v / 100))` / `'MP3Volume ' + (v / 100)` and `get()` reads the stored value (`engine.cvar('volume')` when the engine exports a reader, else the last value set or the default; see Step 3), `bar: { about: { label: 'Half-Life', help }, menu: { master: { help } } }`, `forget: { confirm, clear }`, `fullscreenKeys: ['Escape', 'KeyW', 'KeyT', 'KeyN']`, `sdl: true`. `forget.clear()` deletes the saved games and settings of all four entries (the IndexedDB folders and the localStorage copies `emupedia-half-life-settings/*`) and the shell's own choices, not the downloaded game files.
- `engine.js` `startEngine` additionally resolves with `{ command(text), FS }` (it has `engine.ccall('Cmd_ExecuteString', …)` inside now); `app.js` hands it to the shell.

- [ ] **Step 1: Failing test** `wasm/test/shell-config.test.mjs`: with a fake engine recording `command` calls: the options have `id: 'half-life'`, `sdl: true`, the four `fullscreenKeys`, two volumes; `volumes[0].set(50)` sends `volume 0.5` and `volumes[1].set(100)` sends `MP3Volume 1`; `volumes[0].set(0)` sends `volume 0`; `forget.clear()` with fake storages removes every key that starts with `emupedia-half-life-settings/` and every shell key `half-life.*` and calls the saves' removal for each entry, and leaves a key `hl1-data-v1` (the cache) alone.
- [ ] **Step 2: Implement** `shell-config.js`; the page: `index.html` loads `shell/style.css`, keeps the menu and loader in `.container` and puts a `<div id="shell-mount">` and the canvas where `.game` was, `app.js` creates the shell **before** starting any engine (so its listeners come first): `const shell = createCanvasShell({ ...halfLifeShell({ canvas, engine: lateEngine }), mount })` with a `lateEngine` whose `command` queues until the engine exists; at game start: `container.hidden = true; shell.show(); shell.start()`; `onStop`: unchanged reload (the shell's `stop()` is called first). Delete the three moved modules and their tests; `wasm/README.md` says where they went.
- [ ] **Step 3: The starting value of the volumes.** The sliders must start where the player left them. `get()` of each volume returns the value in the stored copy of `config.cfg` (the localStorage text `settings.js` keeps for the entry that is starting): `readCvar(text, name)` (exported from `shell-config.js`, tested first: `readCvar('volume "0.5"\r\n', 'volume')` is `0.5`, a missing or unreadable line is `null`) gives it, times 100, and `dflt` is used when there is none. After a `set` the value is the one just set. (An engine export `Cvar_VariableString` would be the cleaner route and is not part of this step.)
- [ ] **Step 4: Run** `node --test "wasm/test/*.test.mjs"` and `node wasm/pack-web.mjs`. Expected: tests pass, `docs/` rebuilt with `docs/shell`.
- [ ] **Step 5: Browser check** (the probe harness of the earlier work, or `tools/lib/chrome.mjs` copied): serve the site on a free port; for each of `hc`, `uplink`, `dayone`, `hl1`: start the game, wait for audio nodes, check there is no page error, the bar is in the DOM and not hidden, `#b-full` exists, the engine canvas is inside `#frame` and its box fills the window, a `keydown` dispatched on `#b-settings` does not reach a `window` listener added after the shell was made, a volume slider moved to 40 makes the engine receive `volume 0.4` (spy on `ccall`), the sound button mutes (`gain.value` 0), and the network log has no request for a scaler or `video.js`. Expected: all four pass.
- [ ] **Step 6: Commit.** "Half-Life: the page runs in the Emupedia shell, with its volumes and the shell's browser fixes"; mention the removed files in the body.

### Task 12: The end

- [ ] **Step 1: The Raptor reference** one last time against the final shell: `--compare build/raptor-a.json <new>`; and `node tools/pointer-test.mjs`, `node tools/scaler-test.mjs` (as it can run here), `node tools/pixelfilterjs-test.mjs` (as it can run), each as before this plan (note any that cannot run on this machine and why, as before).
- [ ] **Step 2: The owner's trial** (listed in the final message, not automated): start Half-Life in Chrome from a local server; the bar shows and hides; fullscreen from the bar keeps the bar; Esc in fullscreen reaches the game's menu; the volumes change what is heard; Ctrl+W in fullscreen (lock and `preventDefault`) and in a window (the question); the mouse look does not jump; nothing typed in the settings panel moves the player.
- [ ] **Step 3: Update the memory notes** of this project (`halflife1-modernization`): what step 1 added, where the shell is used, what remains (steps 2 to 4).
- [ ] **Step 4: Report** to the owner: what is committed in each repository, what is not pushed, and what the trial found. Do not push.

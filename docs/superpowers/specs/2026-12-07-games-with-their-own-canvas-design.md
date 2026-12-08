# EmuShell for games with their own canvas: design

Date: 2026-12-07. Status: for the owner's approval; nothing of it is built.
Repositories: `emupedia-shell` (this one, branch `main`), `emupedia-game-half-life1` (branch `wasm-port`), `emupedia-game-raptor` (only tested against, never changed).

## Why

Every Emupedia port is meant to use EmuShell, the page around a recompiled game: the game bar, the settings panel, screen effects, key remapping, volume, UI scale, export and import
of saves and settings. Today it only fits a game with a 320x200 8-bit picture and DOS keyboard and mouse input, which is Raptor, its first user. The Half-Life 1 port (Xash3D FWGS built with
Emscripten, SDL2, its own WebGL2 canvas) has a hand-written page with no bar.

The owner, in their words: Half-Life players should get "a tighter rebinding of keys directly from the game bar instead of the game menus", "some CRT screen effects they can apply for a retro look",
and control of "the volume and music volumes individually". "Each game we add it has to be supported in the EmuShell", and "most of the options that EmuShell has today" should keep working for Half-Life
"even if it means we need to add more hooks in the Half-Life 1 code".

## Goals, non-goals, anti-goals

Goals
- EmuShell runs a game that draws into its own canvas and takes its own keyboard and mouse input, with Half-Life 1 as the first such game, and shows an option only where the game can honour it.
- Half-Life gets: the game bar (fullscreen, volume and mute, settings panel, UI scale, bar position, minimal bar, "ask before closing"), key remapping from the bar, screen effects and brightness, master
  volume plus separate sound-effects and music volumes, export and import of saves and settings, How to play, About, the frame-rate counter.
- A game is described to the shell by a small adapter. The next game needs an adapter, not a copy of the shell.

Non-goals (for Half-Life, in this project)
- The pixel-art scalers, the choice of renderer (2D, WebGL, WebGL 2, WebGPU), frame-rate interpolation and the sub-pixel scroll: they are about a 320x200 picture.
- The DOS INI file and DOS scancodes as the way to remap. Touch controls for Half-Life. Multiplayer.

Anti-goals (a failure even if the rest works)
- Raptor changes: its page, its settings rows, its saved settings and its behaviour must come out as they are now. Raptor pins a shell commit as a git submodule, so it is untouched until the owner moves the pin, but a changed shell must still pass the Raptor check below.
- A copy of the shell per game.
- Half-Life downloading or running the scaler, renderer and shader code (most of the shell's 14,000 lines).

## What is there now (read on 2026-12-07)

The shell (`web/`, plain ES modules, GPL-2.0-or-later, written by an AI with no human review, 19 commits):
- `shell.js` `createShell(options)` builds, in this order: `createStore`, `buildStage` (dom.js), `createCore`, `createBar`, `createVideo`, `createPage`, `createInput`. `shell.attach(module)` hands the game's module to video and input; `start()`, `stop()`, `show()`, `showEnd()`.
- `dom.js` builds the stage: `#frame` holding `#backdrop`, the 320x200 `#screen` canvas, `#scanmask`, the toast, the frame-rate counter, the end-of-game overlay, the bar (`#bar`, `#b-mini`) and the settings panel `#bar-panel`. It also holds the settings model: hidden real controls (`#scaling`, `#effect`, `#brightness`, `#control`, `#osk` and others) that the panel reads labels, help texts and values from. `core.js` looks all of these elements up by id into `core.el`.
- `video.js` (1,070 lines) turns the module's 8-bit picture (`_wasm_get_fb`, `_wasm_get_pal`) into the screen, with the scalers, three renderers (`gl-renderer.js`, `gpu-renderer.js`, 2D) and the effects. Nothing else calls much on it (`video.relayout` from touch; the shell calls `attach`, `start`).
- `input.js` forwards keys with `_wasm_key_event(scancode, down)` and the pointer with `_wasm_pointer_event`, and owns the pointer lock of the Capture mouse button (`pointer.js` asks for raw movement). `touch.js` is the touch controls.
- `page.js`: fullscreen, master volume and mute, the end-of-game overlay, "ask before closing" (`beforeunload`, and a capture-phase `keydown` that calls `preventDefault` on Ctrl+W, which can only work where the browser hands the page the key: the shell says that is fullscreen, where Chrome and Edge hand a page every shortcut but F11). Neither this nor the Keyboard Lock route of the Half-Life page has been tested with a real Ctrl+W.
- `bar.js` (1,405 lines): the bar and the settings panel, built by `describe()` from `describeVideo`, `describeSound`, `describeControls`, `describeInterface`, `describeKeys`, `describeMouse` and the game's `options.bar.menu`. Remapping reads and writes the game's INI (`options.bar.ini`, `options.bar.remap`). Export and import use `options.bar.data`.
- `effect-shaders.js`: 19 effects (`EFFECT_NAMES`: crt, flatcrt, lcd, monolcd, zfast, dotmask, phosphor, tv, tvzero, bevel, retro, bead, rgbprinter, neon, emboss, kuwahara, grayscale, gbgreen, sgbgreen). A shader takes a source texture `uTex`, the output size `uOut` and `uLogical`, how many output pixels make one logical pixel of the picture. As far as read, the logical size is a parameter and they are not tied to 320x200 in themselves; `gl-renderer.js` feeds them a texture it has drawn. A builder should confirm this effect by effect.
- Raptor (`emupedia-game-raptor`, `wasm/web/host.js`, `shell-config.js`) gives the shell its options: model controls, texts, key actions and default scancodes, data export, touch buttons.

The Half-Life engine (`emupedia-game-half-life1`, the Xash3D FWGS fork):
- It draws into one canvas through its WebGL2 renderer and reads keyboard and mouse through SDL2 from the browser. It requests the pointer lock itself, through SDL's relative mouse mode (the page's `web/mouse.js` makes that request raw).
- Volumes are the cvars `volume` (sound) and `MP3Volume` (music), both archived. `Cmd_ExecuteString` is callable from JavaScript because the C function carries `EMSCRIPTEN_KEEPALIVE`; any other engine function can be made callable the same way and the engine rebuilt (`wasm/recipe/build-engine.sh`, about 5 minutes with Docker).
- Key bindings: `Key_SetBinding(keynum, binding)`, `Key_GetBinding(keynum)`, the commands `bind` and `unbind`, `Key_WriteBindings` into `config.cfg`.
- The page today: `wasm/web/` with the menu and loader (`app.js`, `launcher.js`, `data.js`, `zip.js`), `startEngine` (`engine.js`), saved games in IndexedDB (`saves.js`), key bindings and settings kept as copies of `config.cfg` in localStorage (`settings.js`), and the shims `audio.js` (wider sound buffers), `mouse.js` (raw movement), `keyboard.js` (Keyboard Lock in fullscreen and the leave guard), `training.js`, `menu-text.js`, `keys.js` (F6 and F7 quick save keys).

## Approach (decided with the owner)

One shell with a small adapter per game; the shell shows only what the adapter says the game can do. The alternatives were two packages (a core and a DOS part), which costs Raptor more churn for little now, and a copy of the shell for Half-Life, which breaks "each game is supported in EmuShell".

Screen effects on a game that draws its own canvas: a display canvas of the shell, WebGL2, over the game's canvas, fed from it each frame; the game's engine is not touched. With no effect chosen the game's canvas is shown as it is and nothing is copied. The alternative, a final effect pass inside the engine's renderer, is faster but is tied to that renderer; it is the fallback if the copy proves too slow on the owner's machine (a Quadro K5100M, a 2560x1080 display at 144 Hz).

## The adapter

`createShell` (`web/shell.js`) is not changed: it stays synchronous and is the DOS adapter, so Raptor's `shell-config.js` and `host.js` are not edited. A game of the other kind imports a second entry point, `createCanvasShell` (`web/canvas-shell.js`), which assembles the same stage, bar, page and core without importing the picture and input code at all (a synchronous `createShell` could not load those lazily; two entry points can, and the page then downloads none of the scaler code). *(Changed from an earlier draft of this document, which put a `game` option on `createShell`; the bullets below describe what `createCanvasShell` takes.)* It takes the existing options (`id`, `stage`, `bar`, `forget`) and:

- `picture: { kind: 'canvas', canvas }`: the shell puts the game's own canvas in `#frame` in place of `#screen`, does not build the scaler controls or load any scaler, renderer or depixel code (dynamic `import()`), and runs the effects as above. `kind: 'indexed'` is today's behaviour.
- `input: { kind: 'native' }`: the shell installs no key, mouse or touch forwarding and no Capture mouse button. It still isolates the bar's own keys from the game, calls the audio-unlock hook on a gesture, and owns fullscreen and the leave guard. The game owns the pointer lock. The shell also owns fullscreen: the bar lives in `#frame`, so a fullscreen request the game itself makes for its canvas alone (the engine's Video menu, SDL) is redirected to `#frame` by the adapter kit, as the other browser functions are wrapped. The bar overlays the full-window canvas; it does not shrink the game's viewport. Which keys Keyboard Lock is asked for in fullscreen is the adapter's (`fullscreenKeys`): Raptor's stays Escape only, as `page.js` has it now, so its fullscreen behaviour does not change; the SDL kit asks for Escape (the engine's menu key), W, T and N (Ctrl+W, Ctrl+T, Ctrl+N).
- `keys`: what the bar's remapping reads and writes, in place of the INI: a list of actions (id, label, help, group, the default keys), `read()` giving the current keys of each action, `set(action, slot, key)`, `reset()`, and the way a browser key (`KeyboardEvent.code`) becomes the game's own key name. It covers the mouse buttons and the wheel too (for Half-Life MOUSE1 to MOUSE5, MWHEELUP and MWHEELDOWN), so Redefine mouse buttons is the same provider. The INI route stays, wrapped as one such provider.
- `volumes`: a list of `{ id, label, help, default, get(), set(0..1) }` shown in the Sound section, below the master volume and mute that the shell already owns (`shell.sound.attach` with `setVolume`, `setMuted`, `unlock`, `ctx`).
- `data`: today's `bar.data` contract (`available`, `files`, `importable`, `read`, `apply`, `accept`, `edition`), with one change in `bar.js`: `files()` and `read()` may return a promise (Half-Life's saves are IndexedDB databases, one per menu entry, and only the running entry's folder is in the engine's memory, so reading all of them is asynchronous). A synchronous answer, which is what Raptor's gives, works as before.
- The shell derives a capabilities object from these (scalers, renderers, frame rate, sub-pixel scroll, shape and widescreen filler, capture button, touch, steering, INI remapping, effects, brightness, remapping, volumes). `bar.js` builds each section from it: a row whose capability is absent is not built, and the model controls it reads are not created.

The helpers that make an Emscripten and SDL2 port behave in a browser move into the shell as an optional adapter kit, so the next such port gets them: the wide sound buffers with a gain node for the master volume and mute (now `web/audio.js` of the Half-Life page), the raw pointer lock request (`web/mouse.js`), and the key lock and leave guard in fullscreen (`web/keyboard.js`, to be reconciled with `page.js`, see below). The Half-Life page keeps its menu and loader, `startEngine`, saved games, the copies of `config.cfg`, and its game-specific files.

## Half-Life 1 mapping of today's options

| Option | For Half-Life |
|---|---|
| Fullscreen, Ask before closing, UI Scale, Bar position, Keep game bar visible, Minimal bar, Frame rate counter, About | kept, as they are |
| Master volume and mute | kept: a gain node on the engine's sound output |
| Sound effects volume, Music volume | new rows, the cvars `volume` and `MP3Volume`, set by `Cmd_ExecuteString`; the starting value read from `config.cfg` or an engine export |
| Redefine keyboard keys, Redefine mouse buttons, How to play | kept, on the engine's bindings (`bind`, `unbind`, a `Key_GetBinding` export); How to play draws the current bindings |
| Screen effects, Brightness | kept: the display canvas |
| Export data, Import data | kept: one file with the saved games (the IndexedDB folder `/emupedia-half-life-saves/<entry>` of all four menu entries) and their stored settings (the copies of `config.cfg`) |
| Forget data | kept, but what it deletes is named in its question: saved games, settings and the shell's choices for all entries. The downloaded game files (Cache Storage, up to about 170 MB for Retail) and the "intro seen" flag are kept |
| Capture mouse, Capture mouse on click | not built unless the game asks (`capture`, 2026-12-09: the engine owns the lock, and the shell keeps the button and the setting; every lock is raw, and with the setting off the engine's own requests are held back) |
| Scale | built, as the fraction of the window the game draws at: 1x, 0.5x, 0.33x, 0.25x (it was called Picture size) |
| Scaler, Renderer, Frame rate, Sub-pixel scroll, Shape, Widescreen filler | not built (later built for a game that gives them: `picture.renderer`, `picture.frameRate`, `aspect`) |
| Touch controls, Steer with | not built |

## The four steps

Each step is shippable on its own, has tests, and ends with the Raptor check.

1. The adapter architecture. `game` option with the capabilities, the `canvas` picture kind, the `native` input kind, lazy loading of the DOS parts, the Sound section with the `volumes` list, the SDL adapter kit (sound buffers with gain, raw pointer lock, fullscreen and leave guard), and the Half-Life page using the shell as a submodule (`wasm/shell`, packed into `docs/shell` by `pack-web.mjs`) with its menu and loader as the "game's own loader". Done when: the Half-Life page shows the bar with fullscreen, master volume and mute, effects off, the settings panel with only the rows above; the game plays as before; Raptor's bar and settings come out unchanged.
2. Key rebinding from the bar. The `keys` provider for Xash3D: the action list for Half-Life 1, the browser key to engine key name table, the engine exports (`Key_GetBinding`, the key name functions as needed) and a rebuild, writing through `bind` and `unbind`, and the copy of `config.cfg` that `settings.js` keeps. Done when: a key can be rebound from the bar in all four games, the new key works in the game and in the game's own menu, and it is still bound after a reload.
3. Screen effects and brightness on the canvas. The display canvas and the copy, the effects wired to the `uLogical` of the game's canvas, brightness, and a way to get the chunkier look (see what is left to the builder). Done when: all 19 effects that Raptor's WebGL renderers can run are listed for Half-Life, those that look like nothing or like noise at the window's resolution say so in their help text (none is hidden), with no effect nothing is copied, and the cost with an effect on is measured on the owner's machine (this one: Quadro K5100M, 2560x1080, 144 Hz; the measurements are made here, in a visible Chrome window placed off screen, as before). The bar: the 95th-percentile frame time with an effect on is at most 1.15 times the one with effects off at 1920x1080, and the average stays at 60 frames a second or more. A result that misses it stops the step and is reported to the owner; the in-engine effect pass is not one of the four steps and is not built without a new decision. The chunkier look (a render scale) is not needed for the step to pass; it is added if it turns out to be cheap.
4. Data and the rest. Export and import of saved games and settings (one file), Forget data, How to play from the live bindings, About, the "Ask before closing" wording and any remaining rows. Done when: a full export from one browser imports into another, and every row in the mapping table is there or marked not built.

## Testing

- Unit tests with `node:test` for what is plain logic: the capabilities and which rows they give, the adapter validation, the key name table and the parsing of bindings, the export file, the `volumes` rows. The shell has none of that kind today (its checks are the scripts in `tools/`); these go in a `tests/` folder.
- Browser checks with headless Chrome (an own profile, sound muted, `requestPointerLock` replaced before any input, as before): the Half-Life page starts each of its four games with the bar present and no page error; the rows of the settings panel match the mapping table; an effect on and off changes what the display canvas shows and nothing is copied when it is off.
- The Raptor check, at every step: Raptor's page at its own pinned shell commit, and the same page with the changed shell, both started in the same headless Chrome; the list of rows of every settings section, the stored settings keys and the page's console output are the same, and the shell's own scripts (`tools/pointer-test.mjs`, `tools/scaler-test.mjs`, `tools/pixelfilterjs-test.mjs`) still pass.
- Real pointer lock, real Ctrl+W and real fullscreen cannot be tried in automation without taking the owner's mouse and keyboard: each step that depends on them ends with the owner trying it.

## Process

- The shell is changed on `main` of `emupedia-shell` in small commits (the repository's own habit: Emupedia-Bot as author, a descriptive message, the Claude co-author line). Nothing is pushed without the owner saying so; a push needs the GitHub account switch, as for the other repositories.
- Half-Life takes the shell as a submodule. During work it points at the local checkout; when a step is done the shell is pushed first, then the Half-Life repository records that commit and its `docs/` is rebuilt and pushed. GitHub Pages fetches submodules, as it does for the engine's.
- Raptor's pin is not moved by this project.

## Risks

- The copy of the canvas each frame at 2560x1080 and 144 Hz may cost too much. Step 3 measures it before anything depends on it.
- The shell is large, written without a human review, and shared with Raptor. Changes to `bar.js`, `dom.js` and `core.js` are the likely breakages, which the Raptor check is for.
- `page.js` and the Half-Life `keyboard.js` disagree about Ctrl+W (cancel it with `preventDefault` in fullscreen, or ask Keyboard Lock for the keys). Neither is tested with a real Ctrl+W. They are merged into one guard that does both, for the adapters that ask for the key lock; Raptor's behaviour stays as it is. The owner's trial decides which route carries it.
- Every engine export is a rebuild of `xash.wasm` and `raw.js` (Docker Desktop must be started; the disk it uses is nearly full).
- The effects were made for low-resolution pictures: at the window's own resolution some of them (the dot mask, the LCD grid) may look like nothing or like noise.

## My calls (the owner has not decided these)

1. The design lives in this repository, under `docs/superpowers/specs/`.
2. Effects off means no display canvas and no copy.
3. Keys: engine exports (`Key_GetBinding` and the key name functions) rather than parsing `config.cfg`, because a read of the live bindings is smaller and clearer; parsing `config.cfg` after `host_writeconfig` is the fallback.
4. Volumes: master is the shell's gain and mute; "Sound effects" is `volume`, "Music" is `MP3Volume`.
5. The shell id for the Half-Life page is `half-life`, one for all four menu entries; the bindings and the volumes stay per entry, in the copies of `config.cfg` that `settings.js` keeps.
6. The shell's `page.js` replaces `keyboard.js`; the page's `audio.js` and `mouse.js` move into the shell's SDL adapter kit.
7. `bar.data` becomes promise-tolerant (the builder-check answer): the export covers all four entries, so it must read IndexedDB.
8. Forget keeps the downloaded game files and says what it deletes (see the mapping table); exporting and importing cover all entries. The owner is asked to confirm both.
9. The effects bar is stated in step 3 (95th-percentile frame time at most 1.15 times that without effects, average 60 or more); a miss stops the step, and the in-engine pass is a new decision. The owner is asked to confirm this.
10. The key lock keys belong to the adapter, so Raptor's fullscreen is unchanged; the engine's own fullscreen requests are redirected to the shell's frame; the bar overlays the canvas.
11. All effects are listed for Half-Life with a warning in the help text, none hidden; the render scale is optional in step 3.

## Left to the builder

- How the game's canvas is copied: the context may be created without `preserveDrawingBuffer`, so the copy has to run in the same animation-frame turn as the engine's draw (the shell's loop registered after the engine's), or the page forces `preserveDrawingBuffer` when the context is made. Measure both.
- How a player gets a chunkier picture for the effects: a render scale setting (the engine's canvas smaller than the window), if the engine can change it while it runs, or effects at the window's resolution.
- The action list and the default keys of Half-Life 1, and the exact engine functions to export.
- The layout of the new rows, the wording of the help texts, the format of the export file.
- The order of the work inside a step, and the file layout of the adapter kit.

# Native games: the deferred minors of steps 3 and 4. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix every minor the reviews of steps 3 (screen effects, picture size, brightness) and 4 (export, import, How to play) set aside, with a test that failed first for each, and measure what the brightness filter costs.

**Architecture:** Small, separate fixes in the shell (`display.js`, `canvas-video.js`, `canvas-shell.js`, `bar.js`, `style.css`, `zip.js`) and in Half-Life (`idb-store.js`, `settings.js`, `saves.js`, `data-files.js`, `app.js`, `shell-config.js`); no new module. Each fix is one behaviour with one test.

**Tech Stack:** plain ES modules, Chrome over the DevTools protocol (shell `tools/lib/chrome.mjs`), `node` scripts printing `ok`/`FAIL` (shell), `node:test` (Half-Life).

**Spec:** none of its own: the list is the "deferred minors" of the final reviews of step 3 and step 4 (`2026-12-07-native-games-step-3-screen-effects.md`, `...step-4-data-how-to-play.md`, whose designs are in `docs/superpowers/specs/`). Rulings made here are provisional against those designs.

## Global Constraints

- Shell (`emupedia-shell.git`, branch `main`) and Half-Life (`emupedia-game-half-life1.git`, branch `wasm-port`): commit small on those branches, author Emupedia-Bot (configured), every message ends with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. **Nothing is pushed** until the owner says so. Half-Life takes the shell as the submodule `wasm/shell`: `git -C wasm/shell fetch ../../../emupedia-shell.git main`, `git -C wasm/shell checkout <commit>`, `node wasm/pack-web.mjs`, commit both.
- No absolute local paths in anything committed. Routine tests are self-contained (no game data, no other repository); a check that needs the game data is a one-time script and says so in its header.
- Raptor shows no regression. After every task that edits `web/bar.js`, `web/dom.js`, `web/core.js`, `web/style.css` or `web/zip.js`, from the shell repo: `node tools/raptor-reference.mjs --site=../emupedia-game-raptor.git/docs --shell=web --out=build/x.json`, then `node tools/raptor-reference.mjs --compare build/raptor-a.json build/x.json` must print "the same", and `node tools/stage-check.mjs` (`--only=<text>`) must pass.
- Never discard uncommitted work with a git command (`checkout -- file`, `stash`, `reset --hard`): for a trial edit (a mutation check) copy the file aside and copy it back.
- Shell suites and their counts before this plan: picture-size-test 9, canvas-video-test 9, gamekeys-test 10, zip-test 4, volumes-test 7, native-test 13, page-test 5, sdl-audio-test 16, sdl-pointer-test 7, sdl-fullscreen-test 5, pointer-test 7, stage-check 63. Half-Life: `node --test "wasm/test/*.test.mjs"` 191 pass.
- Subagents, if any, run on Sonnet or smaller.

## Review Focus

1. A frame with no box (the stage hidden at the menu, `display: none`): no effect is drawn, the game is not asked for a 1x1 picture, and the game's canvas is never black while nothing has been drawn over it (Tasks 1, 2).
2. A ZIP that lies in its headers (a deflate bomb with a small declared size, many wanted entries, an oversize saved game): memory stays bounded by the declared size and a total, and the import says it is damaged (Tasks 4, 6).
3. An import over saved games that exist under a name of another case, or whose picture the file does not have: no duplicate and no stale picture is left, and the confirm question names what is replaced (Tasks 5, 6).
4. An export made right after the player changed a binding in the running game has the binding (Tasks 6, 7).
5. A game with no Picture size option never reads that a smaller Picture size helps (Task 2).

---

### Task 1: The display waits for its first picture, rests when it is not seen or the game has ended

**Files:**
- Modify: `web/display.js`, `web/canvas-video.js` (`stop()` and `start()` of what it returns), `web/canvas-shell.js` (`stop()`, `start()`, `picture.display`)
- Test: `tools/stage-check.mjs`

**Interfaces:**
- Produces: `createDisplay(...)` also returns `pause()` (the frame loop stops; the effect class and the last picture stay) and `resume()` (copies again from the next frame, when an effect is chosen). `bindCanvasVideo(...)` also returns `stop()`/`start()` calling those on its display (nothing when it has none). `createCanvasShell(...).stop()` and `.start()` call them; `.picture` also has `get display()` (the display or null).
- Behaviour: the class `effect` of the frame is added after the first successful draw (before it the game's canvas shows); `draw()` copies nothing while `frame.clientWidth` or `clientHeight` is 0; `show()` while paused only records the effect.

- [ ] **Step 1: Write the failing checks** in the display section of `tools/stage-check.mjs`, with `SYNTH`: (a) `'the effect class comes with the first copy: until then the game's canvas shows'` (right after `show('grayscale')` the frame has no `effect` class; once `copies >= 1` it has; with a 0x0 source it never has); (b) `'a frame with no box is not drawn, and is drawn again when it has one'` (`frame.style.display = 'none'`, 300 ms: `copies` unchanged; back: it grows); (c) `'pause() stops the copies and keeps the effect and the last picture, resume() goes on'` (copies constant, class kept, display not hidden, `DISPLAY_PIXELS` unchanged; then grows after `resume()`); (d) `'stop() of the shell pauses the display and start() goes on'` (through the shell `MAKE_VIDEO_SHELL` makes, `window.__shell.picture.display`).
- [ ] **Step 2: Run** `node tools/stage-check.mjs --only="display"` and `--only="stop() of the shell"`. Expected: the four new checks FAIL (class already present; copies grow with no box; `pause` is not a function).
- [ ] **Step 3: Implement** the above in `display.js` (a `shown` flag reset by `hide()`, a `paused` flag tested by `tick()` and `show()`), `canvas-video.js`, `canvas-shell.js`.
- [ ] **Step 4: Run** `node tools/stage-check.mjs`. Expected: 67 checks, all pass. `node tools/canvas-video-test.mjs`: 9 passed.
- [ ] **Step 5: Commit** (`Display: the effect shows after its first picture, rests with no box and when the game has ended`).

### Task 2: The game is not asked for a size it cannot have; fullscreen asks again; the words fit a game with no Picture size

**Files:**
- Modify: `web/canvas-video.js`
- Test: `tools/stage-check.mjs`, `tools/canvas-video-test.mjs`

**Interfaces:**
- Produces: `EFFECT_CHOICES[i].what` (the help without the sentence about cells); `canvasVideoModel({ picture: false })` ends the help of the effects that draw cells with `At the size of the window a cell of the picture is one screen pixel and this shows little.`, and its Effects tooltip does not mention Picture size; with `picture: true` the model is as before.
- Behaviour: `ask()` does nothing while `frame.clientWidth` or `clientHeight` is 0 (the ResizeObserver asks when the box is back); a `fullscreenchange` on the document asks again after the `debounce` quiet (the engine takes the screen's size itself, and the shell says it once more).

- [ ] **Step 1: Write the failing checks.** `stage-check`: `'no size is asked while the frame has no box, and the box is asked for when it comes back'` (hide the frame, choose Third, `__asked` unchanged; show it: one ask with `EXPECT_ASK(3)`); `'a change of fullscreen asks for the size again'` (dispatch `fullscreenchange` on `document` after a Third was asked: `__asked` has one more, the same size). `canvas-video-test`: `'a game with no Picture size says nothing of it in the effects, and one with it does'` (the model of `picture: false` has no `Picture size`, no `smaller picture`, and the cells sentence above; `picture: true` has `a smaller Picture size shows it`).
- [ ] **Step 2: Run** `node tools/stage-check.mjs --only="asked"` and `node tools/canvas-video-test.mjs`. Expected: the three new checks FAIL (`__asked` has a 1x1 ask; no second ask; the sentence is the old one).
- [ ] **Step 3: Implement** in `canvas-video.js`.
- [ ] **Step 4: Run** both. Expected: all pass (stage-check 69, canvas-video-test 10).
- [ ] **Step 5: Commit** (`Picture size: nothing is asked of a hidden frame, fullscreen asks again, and the effects' words fit a game without a size`).

### Task 3: The Video row shows the choice, the brightness filter is on what shows, How to play says when the game has not started

**Files:**
- Modify: `web/bar.js` (the Video row's value at `goRow('Video', ...)`, `howToGameKeysHtml()`), `web/style.css` (the `.frame.bright` rule)
- Test: `tools/stage-check.mjs`

**Interfaces:**
- Behaviour: a canvas game's Video row (no scaler) has the value `effect label, picture size label`, each only when it is not Off / not Full (`CRT`, `Half`, `CRT, Half`, or empty); a game with a scaler keeps its value. While `.frame.effect` shows, `.game-canvas` has no brightness filter (`.frame.bright:not(.effect) .game-canvas`); `.display` keeps it. `howToGameKeysHtml()` ends its This page section with `<p class="how-note">The game has not started yet: the keys it uses are listed here once it runs.</p>` when `!gameKeysOn()`, and not otherwise.

- [ ] **Step 1: Write the failing checks.** `'the Video row of a canvas game shows its effect and its picture size'` (Off and Full: empty; CRT: `CRT`; Half: `Half`; both: `CRT, Half`); `'with an effect showing the brightness filter is on the display and not on the game's canvas'` (computed `filter` of `#g` is `none`, of `canvas.display` is `brightness(1.5)` at 150; with no effect `#g` has it); `'How to play of a game that has not started says so, and not after it has'`.
- [ ] **Step 2: Run** `node tools/stage-check.mjs --only="Video row of a canvas"` etc. Expected: three FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node tools/stage-check.mjs` (72 pass) and the Raptor compare (Global Constraints). Expected: "the same".
- [ ] **Step 5: Commit** (`Game bar: the Video row has the choice, brightness filters what shows, How to play says when the game has not started`).

### Task 4: A ZIP cannot make the import allocate more than it declares

**Files:**
- Modify: `web/zip.js`, `web/bar.js` (`importable`, the loose files in `readImport`)
- Test: `tools/zip-test.mjs`, `tools/stage-check.mjs`

**Interfaces:**
- Produces: `readZip(bytes, want, maxSize = 64 * 1048576, maxTotal = 256 * 1048576)`: a deflated entry stops inflating as soon as its output passes the declared size (`<name> is damaged`); the wanted entries' declared sizes added up past `maxTotal` is `the files in the ZIP file are too large (<n> MB)`. `data.importable(name, path, size)`: the bar passes the size as a third argument (a ZIP entry: its declared size; a loose file: `file.size`).

- [ ] **Step 1: Write the failing tests.** `zip-test`: `'a deflated entry that is larger than its header says stops being inflated at that size'` (a real 64 MB run of zeros deflated, declared size 1000, `DecompressionStream` wrapped to count bytes produced: it throws `damaged` and produced is under 8 MB); `'many wanted entries past the total are refused'`. `stage-check`: `'Import data tells the game the name, the path and the size of a file'` (a fake `data.importable` records its arguments for a ZIP entry and a loose file).
- [ ] **Step 2: Run** `node tools/zip-test.mjs`, `--only="Import data tells"`. Expected: FAIL (produced about 64 MB; no total check; size missing).
- [ ] **Step 3: Implement** (read the inflated stream chunk by chunk and cancel it at the limit).
- [ ] **Step 4: Run** `node tools/zip-test.mjs` (6 passed), `node tools/stage-check.mjs` (73 pass), Raptor compare. Expected: all pass, "the same".
- [ ] **Step 5: Commit** (`Import: a ZIP file that lies about its sizes cannot make the page allocate more than they say`).

### Task 5: The stores and the settings serve the import (Half-Life)

**Files:**
- Modify: `wasm/web/idb-store.js`, `wasm/web/settings.js`, `wasm/web/saves.js`
- Test: `wasm/test/idb-store.test.mjs`, `wasm/test/settings.test.mjs`, `wasm/test/saves.test.mjs`

**Interfaces:**
- Produces: `store.names(id): Promise<string[]>` (the file names of the entry's save folder; `[]` with no database, none made); `store.writeFolder(id, files, remove = [])` deletes the records named in `remove` and puts `files` in the same transaction (all or nothing); `readStored(id, storage)` returns the texts as `createSettings(...).apply` would give them (the one-time `s_lerping` clean-up of a copy older than version 2 done), so that an export has current text; `saves.halt()` returns the promise of the pass in flight (resolved at once when there is none), and never rejects.

- [ ] **Step 1: Write the failing tests.** `idb-store`: `names` of an entry with no database is `[]` and makes none; after a write it lists the names; `writeFolder` with `remove` deletes those records and writes the others, and when a put fails the removed records are still there. `settings`: `readStored` of a copy with no version or version 1 and `s_lerping "0"` has no such line, and a `writeStored` of it, followed by `createSettings(...).apply`, gives a config without it; a copy of version 2 is returned as it is. `saves`: `halt()` is pending while a pass is running and resolves when it ends; with no pass it resolves.
- [ ] **Step 2: Run** `node --test wasm/test/idb-store.test.mjs wasm/test/settings.test.mjs wasm/test/saves.test.mjs`. Expected: the new tests FAIL (`names` is not a function; the line is there; `halt()` is undefined).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same. Expected: all pass.
- [ ] **Step 5: Commit** (`Half-Life: the stores list and remove names, a stored copy is migrated when read, halt() answers when the pass is over`).

### Task 6: What the import takes, and says (Half-Life)

**Files:**
- Modify: `wasm/web/data-files.js`
- Test: `wasm/test/data-files.test.mjs`

**Interfaces:**
- Consumes: `store.names`, `store.writeFolder(id, files, remove)`, `settings.read/write` (Task 5).
- Produces: `createDataFiles({ store, settings, halt, resume, prepare = () => {} })`: `files()` first awaits `prepare()` (a failure of it is ignored: the export is of what is stored); `accept` is `'.zip,.json'`; `importable(name, path, size)` is false for a file over its limit (saved game 8 MB, picture 4 MB, config 64 KB) when a size is given; `read()` takes a config only when its text has `Generated by Xash3D FWGS` (otherwise it is listed as not used), and for an entry with saved games asks `store.names(id)` (a failure means none): its line is `N saved games` and, when the entry has some by the same name in any case, ` (replacing the ones named a, b and c that are here now)`, at most 8 names then `and N more`; `parts.entries[i].remove` is the names there that the import makes stale (the same stem, another case, or the picture of a saved game the file brings without one); `apply()` awaits `halt()` first and passes `remove` to `writeFolder`.

- [ ] **Step 1: Write the failing tests** for each line above, in the style of the file (`make()` gets `names`, `prepare`, and a `halt` that resolves later): export calls `prepare` before reading settings and survives its failure; `accept`; `importable` with sizes; a config without the header is in `unusable`; the line names the replaced saves (and does not when none exist, and survives `names` rejecting); `A.sav`+`A.bmp` here and `a.sav` imported removes both and writes `a.sav`; `a.sav` imported with no picture removes the old `a.bmp`; an exact same-name picture is overwritten, not removed; `apply` writes only after a delayed `halt()` resolved.
- [ ] **Step 2: Run** `node --test wasm/test/data-files.test.mjs`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it, then `node --test "wasm/test/*.test.mjs"`. Expected: all pass.
- [ ] **Step 5: Commit** (`Half-Life: Import names what it replaces and leaves no stale picture, takes only what the engine wrote and what fits, and Export has the latest settings`).

### Task 7: The page uses them, the shell moves, the real engine agrees (Half-Life)

**Files:**
- Modify: `wasm/web/app.js` (`prepare: () => engine.saveSettings()`, `halt` returns `saves?.halt()`), `wasm/web/shell-config.js` (`bar.texts.nothingToImport`), `wasm/README.md`, `wasm/roundtrip-check.mjs`, `wasm/shell` (submodule), `wasm/docs` (`node wasm/pack-web.mjs`)
- Test: `wasm/test/shell-config.test.mjs`, `wasm/roundtrip-check.mjs`

**Interfaces:**
- `nothingToImport` text: `There is nothing in the chosen file that this game can use.` then a blank line, `Choose a ZIP file made by Export data. A saved game or a settings file on its own cannot be imported: in the ZIP file the saved games are in folders named after the entry (hc/valve/save/NAME.sav, with NAME.bmp beside it) and the settings are the file valve/config.cfg of that folder.`

- [ ] **Step 1: Write the failing test** in `shell-config.test.mjs` (the text is given and says `valve/save/NAME.sav`), and extend `roundtrip-check.mjs` so the first browser rebinds a key in the running game and exports at once (no page hide): the ZIP's `valve/config.cfg` has the binding.
- [ ] **Step 2: Run** `node --test wasm/test/shell-config.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement**; move the submodule to the shell's tip, `node wasm/pack-web.mjs`, update the README paragraph on Import (the replaced names, the stale picture, the header, the limits, `.zip,.json`).
- [ ] **Step 4: Run** `node --test "wasm/test/*.test.mjs"` and, with the game data, `node wasm/roundtrip-check.mjs --data=../emupedia-data-halflife1.git --keep=<dir>` (the checks of before and the new one). Expected: all pass.
- [ ] **Step 5: Commit** shell pointer and Half-Life together (`Half-Life: the page asks the engine for its settings before an export, waits for the saved games' pass before an import, and tells what an import can use`).

### Task 8: What the brightness filter costs

**Files:**
- Modify: `wasm/bench-effects.mjs` (`--brightness=<percent>`: the runs also set it, and a run at 100 comes bracketed with them), `wasm/README.md` (the measured numbers, with the noise said)
- Test: none beyond the script itself (a one-time script that needs the game data)

- [ ] **Step 1: Add** `--brightness`, run `node wasm/bench-effects.mjs --gpu-time --effects=off,crt --brightness=150 --rounds=3 --seconds=8` (the user's other GPU use makes noise: bracket the runs and say how far the rounds differ).
- [ ] **Step 2: Record** the result in the README and the ledger. If the filter costs measurably, open a finding for the final report; if not, say so with the spread.
- [ ] **Step 3: Commit** (`Half-Life: bench-effects measures the brightness filter`).

# Key rebinding from the bar (step 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Half-Life player rebinds keys and mouse buttons from the game bar, in all four menu entries; the new key works in the game and in the game's own Controls menu, and is still bound after a reload.

**Architecture:** The shell's bar gets a second, game-agnostic source for its "Redefine keyboard keys" and "Redefine mouse buttons" screens: a `keys` provider that a canvas game passes to `createCanvasShell` (the INI route, which Raptor uses, is not touched). The Half-Life page implements the provider on the engine's own bindings: reads through one new engine export (`Wasm_KeyBinding`, a rebuild), writes through the console commands `bind` and `unbind`, and keeps the copy of `config.cfg` that `settings.js` stores. The action list and the defaults are the game's own files (`valve/gfx/shell/kb_act.lst`, `kb_def.lst`).

**Tech Stack:** ES modules, `node:test` and the shell's `tools/*-test.mjs` scripts, headless Chrome through `tools/lib/chrome.mjs`, Emscripten via Docker (`wasm/recipe/build-engine.sh`).

**Spec:** `docs/superpowers/specs/2026-12-07-games-with-their-own-canvas-design.md` (step 2, "My calls" 3). Step 1's plan is `docs/superpowers/plans/2026-12-07-native-games-step-1-adapter-architecture.md`.

## Global Constraints

- The shell is changed on `main` of `emupedia-shell`, in small commits; Raptor must show no regression after every shell task: `node tools/raptor-reference.mjs --site=../emupedia-game-raptor.git/docs --shell=web --out=build/raptor-<task>.json`, then `node tools/raptor-reference.mjs --compare build/raptor-a.json build/raptor-<task>.json` must print "the same". Every new shell code path is gated on `options.keys`, which `createShell` (Raptor's entry) never passes.
- Commits: Emupedia-Bot author (the repository's config), a descriptive message, and the Claude co-author line. Nothing is pushed without the owner saying so; shell first, then Half-Life (its submodule points at the shell's commit).
- Tests are self-contained: no other repository, no checkout on a fixed path; fixtures are strings inside the test. No absolute local paths (`E:\…`, `C:\Users\…`) in any committed file: use paths relative to the repository.
- The page is served from `docs/` after `node wasm/pack-web.mjs` (Half-Life repo); `docs/` is generated, never edited by hand.
- Half-Life's tests: `node --test "wasm/test/*.test.mjs"`; the shell's: `node tools/<name>-test.mjs` and `node tools/stage-check.mjs`.
- The key lock keys, the sound and the pointer are not touched. Escape stays the engine's menu key and is never bindable from the bar.

## My calls (the owner has not decided these; each is cheap to change)

1. **Two keys per action.** Half-Life's own defaults bind two keys to most actions (`w` and the up arrow for forward), so each action shows two slots, in the same screen, grouped (Movement, Looking, Actions, Weapons, Other). Raptor's screens keep one key per action.
2. **Mouse buttons by list, not by capture.** "Redefine mouse buttons" lists the engine's mouse keys (left, right, middle, button 4, button 5, wheel up, wheel down) and the player picks an action for each from a list, as Raptor's screen does; it does not wait for a mouse press (the click that opened the row would be the press).
3. **Changes apply at once.** The engine reads bindings live, so there is no "restart to apply" row for this provider.
4. **A key does one thing.** The engine binds a key to one command. Binding a key that another action has takes it from that action, and the screen says so ("W no longer does Jump"); nothing is silently swapped.
5. **Reset** gives the entry's own `kb_def.lst` defaults (plus the page's F6 and F7 quick save keys); an entry without that file (Day One) gets the engine's own `resetkeys`.
6. **Refused keys:** Escape (the engine's menu), F11, the Windows and Command keys, the context-menu key. A key whose binding does not read back from the engine is refused too ("cannot be used").
7. **The engine export is one function**, `Wasm_KeyBinding(name) → binding`, in `engine/client/keys.c`, because `Key_StringToKeynum` is static; the page loops over its own key names to read all bindings. Parsing `config.cfg` stays the fallback.

## Review Focus

Things the tests below do not exercise and that are most likely to bite, each with the test that pins it in the task that owns the code:
1. The key pressed to bind also reaches the engine (the player jumps or shoots as they bind it), or a held key stays down when the capture ends. Pinned in Task 2 (capture stops the key at window in capture phase, `keyup` too) and checked live in Task 9.
2. A rebound key is lost after a reload because the stored copy of `config.cfg` is only taken on `pagehide`. Pinned in Task 5 (`saveSettings` writes the config and keeps it) and Task 9 (reload keeps it).
3. The engine's key names are not the browser's: right and left Shift, Ctrl, Alt are one key each; the numpad keys have arrow names; `;` must be `SEMICOLON` in a `bind`, and `\` and quotes may not survive the console parser. Pinned in Task 7 (table tests) and in Task 8 (a bind that does not read back is refused).
4. Day One has its own `kb_act.lst` and no `kb_def.lst`; Hazard Course and Uplink bring a `config.cfg` that clears every key. Reset and the action list must work for each entry. Pinned in Task 6 (fixtures for both shapes) and Task 8.
5. Two actions with the same key after an import or a hand edited config (a key bound to a command that is not in the list at all): the screen must not break or hide keys it does not know. Pinned in Task 1 (`keysByAction` ignores unknown commands and `planRebind` treats them as a displaced action with no label).

## File structure

Shell repository (`emupedia-shell`, `main`):
- Create `web/gamekeys.js` (the pure logic of the provider screens: grouping, slots, the plan of a rebind, validation of a provider), `tools/gamekeys-test.mjs`.
- Modify `web/bar.js` (the Controls gate, `describeGameKeys`, `describeGameMouse`, the capture of the next key for a provider, reset), `web/canvas-shell.js` (pass `options.keys` to the bar), `web/style.css` only if a row needs a rule, `README.md`, `tools/stage-check.mjs`.

Half-Life repository (`emupedia-game-half-life1`, `wasm-port`):
- Create `wasm/recipe/patches/engine-key-binding-export.patch`; modify `wasm/recipe/build-engine.sh` (applies every patch of the folder), `wasm/recipe/README.md`.
- Create `wasm/web/key-lists.js` (the game's `kb_act.lst` and `kb_def.lst`, the groups), `wasm/web/key-names.js` (browser key to engine key name, labels, refused keys), `wasm/web/engine-keys.js` (the provider on the engine), with tests in `wasm/test/`.
- Modify `wasm/web/engine.js` (`binding(name)`, `saveSettings()`), `wasm/web/app.js` and `wasm/web/shell-config.js` (wire the provider), `wasm/README.md`; rebuild `docs/` (`docs/xash3d/xash.wasm`, `raw.js`, `docs/shell/`).

---

### Task 1: The pure logic of the provider screens

**Files:** Create `web/gamekeys.js`, `tools/gamekeys-test.mjs`.

**Interfaces:**
- Produces: `groupActions(actions) → [{ group, actions }]` (groups in order of first appearance); `keysByAction(bindings, actions, label) → Map<actionId, string[]>` (`bindings` is `{ [key]: command }`; keys of an action sorted by `label(key)` case-insensitively; a command that is not an action is ignored); `planRebind({ bindings, actions, action, slot, key, label }) → { ops: [{ key, action }], displaced }`; `planClear({ bindings, actions, action, slot, label }) → { ops }`; `checkKeysProvider(keys)` (throws an `Error` that names the field).
- A provider is `{ actions: [{ id, label, group, help? }], slots, mouse?: { buttons: [{ key, label }] }, live: true, available?() → boolean, fromEvent(e) → { key } | { refused: string }, label(key) → string, read() → bindings, bind(key, action | null), reset() }`. `actions` is an array the provider may fill in later (the bar reads it each time it draws); `available()` (default: true) is false until it has them, and the bar shows no keys rows while it is false.

- [ ] **Step 1: Write the failing tests** in `tools/gamekeys-test.mjs` (same style as `tools/native-test.mjs`: a `tests` object, `ok`/`FAIL` lines, `N passed`): `groupActions keeps the order of first appearance`; `keysByAction lists each action's keys by label and ignores commands that are not actions`; `planRebind moves a slot: the old key is unbound, the new key bound` (ops `[{key:'e',action:null},{key:'f',action:'+use'}]`); `planRebind into an empty slot only binds`; `planRebind of a key another action has names that action as displaced, whether or not it is in the list` (`displaced: '+jump'`, and `'weird'` for an unknown command); `planRebind to the key the slot already has, or a key the action already has in another slot, is no operation` (`ops: []`); `planClear unbinds the slot's key`; `checkKeysProvider names the first missing field` (for `actions`, `slots`, `fromEvent`, `label`, `read`, `bind`, `reset`, a `mouse` without `buttons`).
- [ ] **Step 2: Run** `node tools/gamekeys-test.mjs`. Expected: fails, "Cannot find module".
- [ ] **Step 3: Implement** the five functions in `web/gamekeys.js` (plain objects and `Map`; no DOM).
- [ ] **Step 4: Run** the test. Expected: all pass.
- [ ] **Step 5: Commit** `web/gamekeys.js tools/gamekeys-test.mjs`: "Game keys: the pure logic of a provider's Redefine keys screen".

---

### Task 2: The keyboard screen of a provider in the bar

**Files:** Modify `web/bar.js`, `web/canvas-shell.js`, `tools/stage-check.mjs`.

**Interfaces:**
- Consumes: Task 1.
- Produces: `createBar(core, { keys })`; `createCanvasShell({ keys })` passes it on and validates it with `checkKeysProvider` at once. With `keys`, Controls shows "Redefine keyboard keys" (a screen of group rows and, for each action, `keys.slots` rows "<action> — <key label or none>"), and "Reset keys to defaults". A click on a slot row starts a capture; the next key goes through `keys.fromEvent`; a refused key shows "<reason>" and the capture stays; Escape cancels; a "Leave empty" row clears the slot. After a bind the screen says what was displaced.

- [ ] **Step 1: Write the failing browser checks** in `tools/stage-check.mjs`, using a fake provider (a few actions in two groups, `slots: 2`, an in-memory bindings object, `bind` recording calls, `fromEvent` refusing `Escape` and `F11`): `Controls has the keys rows only when a provider is given` (Raptor's `createShell` page and a canvas shell without `keys` list no new rows); `the keys screen lists the groups, each action twice, with the keys bound`; `a click on a slot, then a key, binds it through the provider, and the key does not reach window` (a listener on window, bubble and capture, sees neither `keydown` nor `keyup`; the provider got `[['f','+use']]` and the old key's unbind); `a key already bound to another action takes it from there and the screen says so`; `a refused key leaves the capture open with the reason`; `Escape cancels without a call`; `Leave empty unbinds the slot`; `Reset keys to defaults calls reset()`.
- [ ] **Step 2: Run** `node tools/stage-check.mjs`. Expected: the new checks fail.
- [ ] **Step 3: Implement** in `web/bar.js`: the gate for Controls (`keys` counts like `KEY_ACTIONS`), `describeGameKeys()` (rows built with the existing `grp`, `go` and `bind` kinds), the capture state `capturing = { game: { action, slot } }` handled by the existing capture-phase window `keydown` listener (so `stopImmediatePropagation` and the swallowed `keyup` come for free), the note rows, reset. Keep `restartNote` off for a provider with `live: true`. Pass `keys` in `createCanvasShell`.
- [ ] **Step 4: Run** `node tools/stage-check.mjs` and `node tools/native-test.mjs`. Expected: all pass.
- [ ] **Step 5: The Raptor reference.** Run and compare as in Global Constraints. Expected: "the same".
- [ ] **Step 6: Commit** "Bar: Redefine keyboard keys from a game's own key provider".

---

### Task 3: The mouse screen of a provider

**Files:** Modify `web/bar.js`, `tools/stage-check.mjs`.

**Interfaces:** Consumes Task 2. With `keys.mouse`, Controls shows "Redefine mouse buttons": a row for each `keys.mouse.buttons` entry ("<label> — <action label or nothing>"), and a click opens a list of the actions (grouped, plus "Nothing"); choosing calls `keys.bind(button.key, action | null)` and returns to the rows.

- [ ] **Step 1: Write the failing checks:** `the mouse screen lists the provider's buttons with their actions`; `choosing an action binds that button through the provider and a second button keeps its own`; `choosing Nothing unbinds`; `a provider without mouse has no such row`.
- [ ] **Step 2: Run** `node tools/stage-check.mjs`. Expected: the new checks fail.
- [ ] **Step 3: Implement** `describeGameMouse()` and its choice view beside `describeMouse` (do not change the DOS ones).
- [ ] **Step 4: Run** `node tools/stage-check.mjs`. Expected: all pass.
- [ ] **Step 5: The Raptor reference** as in Global Constraints. Expected: "the same".
- [ ] **Step 6: Commit** "Bar: Redefine mouse buttons from a game's own key provider".

---

### Task 4: The shell README, and the shell is ready for Half-Life

**Files:** Modify `README.md` (the `keys` option of `createCanvasShell`, its shape, an example; remove "no remapping from the bar yet").

- [ ] **Step 1:** Write the section. **Step 2:** `node tools/gamekeys-test.mjs && node tools/stage-check.mjs`; Raptor reference "the same". **Step 3: Commit** "README: the keys option of createCanvasShell".

---

### Task 5: The engine export and `engine.js`

**Files:** Create `wasm/recipe/patches/engine-key-binding-export.patch`; modify `wasm/recipe/build-engine.sh`, `wasm/recipe/README.md`, `wasm/web/engine.js`, `wasm/test/engine.test.mjs`; rebuild `docs/xash3d/xash.wasm` and `raw.js`.

**Interfaces:** Produces the C function `EMSCRIPTEN_KEEPALIVE const char *Wasm_KeyBinding( const char *keyname )` (the binding of the key with that engine name, `""` for none or an unknown name), in `engine/client/keys.c` under `#if XASH_EMSCRIPTEN`; `startEngine` resolves `{ command, FS, binding(name) → string, saveSettings() }`, where `saveSettings()` runs `host_writeconfig` and `settings.keep(FS)` (the same two steps `writeSettings` takes on `pagehide`).

- [ ] **Step 1: Write the failing tests** in `wasm/test/engine.test.mjs`: `startEngine answers with the binding of a key by name` (the fake module's `ccall` is called with `('Wasm_KeyBinding', 'string', ['string'], ['w'])` and its answer returned); `saveSettings writes the engine's config and keeps the copy` (the fake records `host_writeconfig`, then `settings.keep` was called with the file system).
- [ ] **Step 2: Run** `node --test wasm/test/engine.test.mjs`. Expected: the two new tests fail.
- [ ] **Step 3: Implement** `binding` and `saveSettings` in `wasm/web/engine.js`; make `writeSettings` use `saveSettings`.
- [ ] **Step 4: Run** `node --test wasm/test/engine.test.mjs`. Expected: all pass.
- [ ] **Step 5: The patch and the rebuild.** Write the patch against `engine/client/keys.c` (add `#include <emscripten.h>` under `#if XASH_EMSCRIPTEN`, the function after `Key_GetBinding`), change `build-engine.sh` to apply every `patches/*.patch` in name order, document it in the recipe README. Start Docker Desktop if it is not running, then `bash wasm/recipe/build-engine.sh <engine-source> <work-dir>` as the recipe README says (about 5 minutes). Expected: `<work-dir>/patched/dist` with a `SHA256SUMS`.
- [ ] **Step 6: Check the export.** `node -e` over `<work-dir>/patched/dist/xash.wasm`: the export names contain `Wasm_KeyBinding`, `Cmd_ExecuteString` and `Key_SetBinding` is not required. Then `node wasm/pack-web.mjs` (it checks the files against their `SHA256SUMS`) and `node --test "wasm/test/*.test.mjs"`.
- [ ] **Step 7: Commit** the patch, the script, the README, `engine.js`, the test and `docs/` ("Engine: one export to read a key's binding by name").

---

### Task 6: The game's own key lists

**Files:** Create `wasm/web/key-lists.js`, `wasm/test/key-lists.test.mjs`.

**Interfaces:** Produces `parseActions(text) → [{ id, label, group }]` (from `kb_act.lst`: `"+forward"<tabs>"Move forward"`, in file order; `group` from the table below); `parseDefaults(text) → [{ key, action }]` (from `kb_def.lst`; the key text unescaped, so `"\\"` is `\`); `GROUPS` order: `Movement`, `Looking`, `Actions`, `Weapons`, `Other`; `groupOf(command)`.

- [ ] **Step 1: Write the failing tests** with short fixtures inside the test (a retail-shaped `kb_act.lst` of eight lines, a `kb_def.lst` of eight lines with `"\\"` and `";"` and two keys for one action, and a Day One shaped list that has `+moveup` and no `quit`): `parseActions keeps the file's order, the labels and the commands with a space in them` (`"impulse 100"`, `"save quick"`); `parseActions puts every command of the fixtures in a group, and one it does not know in Other`; `parseDefaults gives each key with its action, unescaped`; `lines that are not pairs are ignored`.
- [ ] **Step 2: Run** `node --test wasm/test/key-lists.test.mjs`. Expected: fails. **Step 3: Implement** (`+forward +back +moveleft +moveright +jump +duck +moveup +movedown +speed +strafe` are Movement; `+left +right +lookup +lookdown centerview +mlook +klook` Looking; `+attack +attack2 +reload +use impulse 100 impulse 201` Actions; `slot1`…`slot10 invprev invnext lastinv` Weapons; the rest Other). **Step 4: Run** the test. Expected: passes. **Step 5: Commit** "Key lists: the game's own action list and defaults".

---

### Task 7: Browser keys to engine key names

**Files:** Create `wasm/web/key-names.js`, `wasm/test/key-names.test.mjs`.

**Interfaces:** Produces `engineKey(code) → string | null` (`KeyboardEvent.code` to the engine's key name), `refusal(code) → string | null` (why a key cannot be bound), `keyLabel(name) → string`, `ENGINE_KEYS` (every name the page reads bindings for, including `MOUSE1`…`MOUSE5`, `MWHEELUP`, `MWHEELDOWN`), `MOUSE_KEYS = [{ key, label }]`.

- [ ] **Step 1: Write the failing tests:** `letters and digits are the engine's single characters` (`KeyW` → `w`, `Digit1` → `1`); `left and right Shift, Ctrl and Alt are one key each`; `the numpad has the engine's arrow names` (`Numpad8` → `KP_UPARROW`, `Numpad0` → `KP_INS`, `NumpadDecimal` → `KP_DEL`, `NumpadEnter` → `KP_ENTER`); `the semicolon is spelled out` (`SEMICOLON`); `the editing keys` (`PageUp` → `PGUP`, `Insert` → `INS`, `Delete` → `DEL`, `Space` → `SPACE`, `Backspace` → `BACKSPACE`, arrows `UPARROW`…); `Escape, F11, Meta and ContextMenu are refused with a reason, F1 to F10 and F12 are not`; `an unknown code is null`; `labels are readable` (`UPARROW` → `Up arrow`, `MOUSE1` → `Left mouse button`, `w` → `W`, `KP_END` → `Num 1`); `every name engineKey can give is in ENGINE_KEYS`.
- [ ] **Step 2: Run** `node --test wasm/test/key-names.test.mjs`. Expected: fails. **Step 3: Implement.** **Step 4: Run.** Expected: passes. **Step 5: Commit** "Key names: browser keys to the engine's, with labels".

---

### Task 8: The provider on the engine

**Files:** Create `wasm/web/engine-keys.js`, `wasm/test/engine-keys.test.mjs`.

**Interfaces:** Produces `engineKeys({ engine, quickKeys }) → keys provider` (the shape of Task 1) with `start({ actions, defaults })`, called when an entry starts: it fills `actions` in place (so `available()` turns true) and keeps `defaults` for `reset()`. `engine` is `{ command(text), binding(name), saveSettings() }`; `slots: 2`; `live: true`; `mouse: { buttons: MOUSE_KEYS }`; `fromEvent(e)` uses `refusal` and `engineKey`; `label` is `keyLabel`; `read()` asks `engine.binding` for every `ENGINE_KEYS` name and returns the non-empty ones; `bind(key, action)` sends `bind "<key>" "<action>"` or `unbind "<key>"`, calls `engine.saveSettings()`, and throws `Error('cannot be used')` when `engine.binding(key)` does not read back as the action; `reset()` sends `unbindall` then a `bind` for each of `defaults` and `quickKeys` (`resetkeys` instead when `defaults` is empty), then `saveSettings()`.

- [ ] **Step 1: Write the failing tests** with a fake engine that keeps a bindings object and understands `bind`, `unbind`, `unbindall` and `resetkeys` (as lines): `read gives the bindings the engine has for the keys the page knows`; `bind sends the engine's command and saves the settings`; `unbind sends unbind`; `a bind that does not read back throws and leaves the settings alone` (a fake that drops `\`); `reset starts from unbindall, applies the entry's defaults and the quick save keys, and saves once`; `reset of an entry without defaults sends resetkeys and the quick save keys`; `fromEvent returns the key, or why it was refused`; `the provider passes checkKeysProvider's shape` (import the shell's `web/gamekeys.js` through the submodule path used by the page, `../shell/web/gamekeys.js`).
- [ ] **Step 2: Run** `node --test wasm/test/engine-keys.test.mjs`. Expected: fails. **Step 3: Implement.** **Step 4: Run.** Expected: passes. **Step 5: Commit** "Engine keys: the key provider on the engine's own bindings".

---

### Task 9: The Half-Life page uses it

**Files:** Modify `wasm/web/app.js`, `wasm/web/shell-config.js`, `wasm/test/shell-config.test.mjs`, `wasm/README.md`; move the `wasm/shell` submodule to the shell's new `main`; rebuild `docs/`.

**Interfaces:** `halfLifeShell({ …, keys })` adds `keys` to the options it returns; `app.js` makes the provider at page load, over the same stand-in engine object the volumes use (extended with `binding` and `saveSettings`, no-ops until the engine is up), and calls `keys.start({ actions: parseActions(…), defaults: parseDefaults(…) })` when an entry starts, from `valve/gfx/shell/kb_act.lst` and `kb_def.lst` in the entry's `files`, read before `startEngine` takes the files. Until then `available()` is false and the bar shows no keys rows.

- [ ] **Step 1: Write the failing test** in `wasm/test/shell-config.test.mjs`: `the options carry the key provider it is given`. **Step 2: Run** (fails). **Step 3: Implement** the wiring. **Step 4: Run** `node --test "wasm/test/*.test.mjs"`. Expected: all pass.
- [ ] **Step 5: Move the submodule** to the shell's new `main` (`git -C wasm/shell fetch origin main` then check out the commit), `node wasm/pack-web.mjs`, and check in a visible Chrome (`node wasm/serve.mjs`): for each of the four entries the bar's Controls has the keys screens; rebind Jump from Space to `x` and the player jumps on `x`; the game's own Controls menu (F4) names `X`; an old key is free; bind a key that another action has and read the displaced note; refuse Escape; set MOUSE2 to Jump from the mouse screen; reload and every change is still there; Reset gives the defaults; Forget data clears them. Expected: no page error, no engine error in the console.
- [ ] **Step 6: Commit** the Half-Life repository ("Half-Life: rebind keys and mouse buttons from the game bar"), including `docs/` and the new submodule pointer.

---

### Task 10: The end

- [ ] **Step 1: The Raptor reference** one last time (compare "the same"), all of the shell's tool tests, `node tools/stage-check.mjs`, `node --test "wasm/test/*.test.mjs"`.
- [ ] **Step 2: The owner's trial** (listed in the final message, not automated): rebind with the real keyboard in Chrome; the key pressed to bind does not move the player; Ctrl, Shift and the numpad keys on the owner's keyboard; the mouse wheel on the owner's mouse.
- [ ] **Step 3: Update the memory note** of this project (`halflife1-modernization`): what step 2 added, what remains (steps 3 and 4).
- [ ] **Step 4: Report** to the owner: what is committed in each repository, what is not pushed, and what the trial found. Do not push.

# Native games, step 4: export and import, How to play, the key pictures and the wording. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Half-Life gets Export data and Import data (all four menu entries' saved games and stored settings, in one ZIP that imports into another browser), a How to play drawn from the live bindings with the key pictures, and a panel whose words fit it; Raptor does not change.

**Architecture:** The shell already has the export and import machinery (`bar.data`) and `dataRows`; Half-Life gives it a `data` object built by `wasm/web/data-files.js` over a small store (the engine's IDBFS databases, read and written directly in IDBFS's record format) and the stored settings, stopping the page's writers before it writes. The shell's bar learns How to play for a game with a `keys` provider, words of its own for a canvas game, and two small fixes. `pack-web.mjs` publishes `web/keys/`.

**Tech Stack:** plain ES modules, IndexedDB, Chrome over the DevTools protocol (`tools/lib/chrome.mjs` of the shell), `node:test` (Half-Life) and `node` scripts printing `ok`/`FAIL` (shell).

**Spec:** `docs/superpowers/specs/2026-12-07-step-4-data-how-to-play-design.md` (it extends step 4 of `2026-12-07-games-with-their-own-canvas-design.md`; both are in the shell repository).

## Global Constraints

- Shell (`emupedia-shell.git`, branch `main`) and Half-Life (`emupedia-game-half-life1.git`, branch `wasm-port`): commit small on those branches, author Emupedia-Bot (configured), every message ends with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Nothing is pushed. Half-Life takes the shell as the submodule `wasm/shell`: move it with `git -C wasm/shell fetch ../../../emupedia-shell.git main`, `git -C wasm/shell checkout <commit>`, `node wasm/pack-web.mjs`, and commit both.
- No absolute local paths in anything committed (relative paths or arguments only). Routine tests are self-contained: no game data, no other repository; a Chrome started by the shell's harness with synthetic data is fine. A check that needs the game data is a one-time script and says so in its header.
- Raptor shows no regression. After every task that edits `web/bar.js`, `web/dom.js`, `web/core.js` or `web/style.css`, from the shell repo: `node tools/raptor-reference.mjs --site=../emupedia-game-raptor.git/docs --shell=web --out=build/x.json`, then `node tools/raptor-reference.mjs --compare build/raptor-a.json build/x.json` must print "the same", and `node tools/stage-check.mjs` (`--only=<text>` runs the checks whose name has it) must pass.
- Never discard uncommitted work with a git command (`checkout -- file`, `stash`, `reset --hard`): for a trial edit, copy the file aside and copy it back.
- The shell's id for the Half-Life page is `half-life`; the menu entries are the ids of `GAMES` in `wasm/web/games.js` (`hc`, `uplink`, `dayone`, `hl1`, `hldm`). The engine's save database for an entry is `saveStore(id)` of `saves.js` (`/emupedia-half-life-saves/<id>`), IDBFS version 21, object store `FILE_DATA` (no key path, index `timestamp`); a file is one record, key `<database name>/<file>`, value `{ timestamp: Date, mode: 33206, contents: Uint8Array }`; a saved game is `NAME.sav` (starts with `JSAV`) and `NAME.bmp` (starts with `BM`). The stored settings of an entry are the localStorage item `settingsKey(id)` of `settings.js`: JSON `{ 'valve/config.cfg': text, 'valve/opengl.cfg': text, version }`.
- The ZIP names: `<id>/valve/save/<name>.sav|.bmp`, `<id>/valve/config.cfg`, `<id>/valve/opengl.cfg`; the shell adds `half-life-web-settings.json`.
- Subagents, if any, run on Sonnet or smaller.

## Review Focus

Failure modes the spec implies; each has a test in the task that owns the code.
1. An import while a game is running (its pending writes would undo it): the page's writers are stopped before the first write and stay stopped; after the reload the imported data is there (Tasks 1, 2 and 8).
2. A damaged or hostile ZIP: wrong magic, oversize files, a name with `..`, a backslash or the wrong depth, an entry that is not in `GAMES`, a thumbnail with no saved game, names in capitals (lower-cased): nothing outside `<id>/valve/` is written and what fails is listed as not used (Task 2).
3. No IndexedDB, no database yet, or `indexedDB.databases` missing: Export says there is nothing to export, a database is never made just to look, an import that cannot write throws and changes nothing for that entry (Tasks 2 and 3).
4. A failure part of the way through an import (one entry written, the next fails): the error reaches the shell, and the stored settings are not changed for an entry whose saved games failed (Task 2).
5. How to play with no keys bound, a key bound to a command the game has no action for, a game that gives no `code`, a rebinding after the page was opened: it lists what is bound now, ignores the rest, and draws a text key where there is no picture (Task 4).

---

### Task 1: Stored settings helpers and `saves.halt()` (Half-Life)

**Files:**
- Modify: `wasm/web/settings.js`, `wasm/web/saves.js`
- Test: `wasm/test/settings.test.mjs`, `wasm/test/saves.test.mjs`

**Interfaces:**
- Produces in `settings.js`: `readStored(id, storage = globalThis.localStorage): { [path: string]: string }` (the texts of the item `settingsKey(id)` without `version`; `{}` when there is none or it cannot be read) and `writeStored(id, texts, storage = globalThis.localStorage): void` (stores `{ ...texts, version: VERSION }`; throws when the browser will not keep it). `createSettings` reads and writes through them (no change of behaviour).
- Produces in `saves.js`: `halt(): void` on the object `createSaves` returns: from then on `changed()` and `flush()` do nothing (flush resolves at once), and a store pass that is waiting does not run.

- [ ] **Step 1: Write the failing tests.** `settings.test.mjs`: with a fake storage (a Map with `getItem`/`setItem`), `writeStored('hc', { 'valve/config.cfg': 'a' })` then `readStored('hc')` is `{ 'valve/config.cfg': 'a' }` (no `version`) and the item has `version` 2; `readStored` of a missing item and of text that is not JSON is `{}`; `writeStored` into a storage whose `setItem` throws rethrows. `saves.test.mjs`: after `halt()`, `changed()` then the `later` task does not call `syncfs`, and `await flush()` resolves without calling it; before `halt()` they still do (the existing tests keep passing).
- [ ] **Step 2: Run** `node --test wasm/test/settings.test.mjs wasm/test/saves.test.mjs`. Expected: the new tests FAIL (`readStored`, `halt` are not defined).
- [ ] **Step 3: Implement** both in the signatures above; `createSettings` uses `readStored`/`writeStored` with its `store()`.
- [ ] **Step 4: Run** `node --test "wasm/test/*.test.mjs"`. Expected: all pass.
- [ ] **Step 5: Commit** `Half-Life: the stored settings of an entry can be read and written without its game, and the saves can be halted`.

---

### Task 2: The logic of export and import (Half-Life)

**Files:**
- Create: `wasm/web/data-files.js`
- Test: `wasm/test/data-files.test.mjs`

**Interfaces:**
- Consumes: `GAMES` (`games.js`), `readStored`/`writeStored` (Task 1), the shell's `bar.data` contract (`available()`, `files()`, `importable(name)`, `read(entries)` giving `{ lines, later, parts, unusable }`, `apply(parts)`, `accept`, `edition()`).
- Produces: `createDataFiles({ store, settings, halt }): { accept, edition, available(), files(), importable(name), read(entries), apply(parts) }` where `store` is `{ available(): boolean, list(): Promise<string[]> (the entry ids that have a database), readFolder(id): Promise<{ name, bytes }[]> (the files of the entry's save folder, by file name), writeFolder(id, files: { name, bytes }[]): Promise<void> (all or nothing) }`, `settings` is `{ read(id), write(id, texts) }` (`readStored`/`writeStored` with the page's storage), `halt()` stops the page's writers. `accept` is `'.zip,.sav,.bmp,.cfg,.json'`; `edition()` is `''`.
- `files()`: for each id of `GAMES` that `store.list()` has, `{ name: '<id>/valve/save/<file>', bytes }` for every file of `store.readFolder(id)`, and for each stored settings text `<id>/valve/<config.cfg|opengl.cfg>`; `[]` when there is nothing.
- `importable(name)`: true exactly for `<id>/valve/save/<file>.sav|bmp` (a file name of letters, digits, `_`, `-`, `.`, no other `.` before the extension, at most 64 characters), `<id>/valve/config.cfg` and `<id>/valve/opengl.cfg`, for an id of `GAMES`, in any case.
- `read(entries)`: lower-cases the names; a `.sav` is usable when it starts with `JSAV` and has at most 8 MB, a `.bmp` when it starts with `BM`, has at most 4 MB and a `.sav` of the same name in the same entry, a config when it is UTF-8 text of at most 64 KB with a line; the rest are in `unusable` (by name as given). `lines`: for each entry that has anything usable one line, `• <title>: <n> saved game(s) (a saved game of the same name is replaced)` plus `, its keys and settings` when it has a config; `later: []`; `parts: { entries: [{ id, files: [{ name, bytes }], configs: { 'valve/config.cfg'?: text, 'valve/opengl.cfg'?: text } }] }`.
- `apply(parts)`: calls `halt()` first, then for each entry: `await store.writeFolder(id, files)` when it has saved games, and only after that `settings.write(id, { ...settings.read(id), ...configs })` when it has configs; an error from either is rethrown and the following entries are not written.

- [ ] **Step 1: Write the failing tests** with a store in memory (a Map of id to Map of name to bytes, `list` giving the ids that have one) and a settings object over a Map: `files()` names and bytes for two entries with saves and settings, and `[]` for an empty store; `importable` for each accepted shape and for `hc/valve/save/../x.sav`, `hc\\valve\\save\\x.sav`, `hc/valve/save/a/b.sav`, `nope/valve/save/x.sav`, `hc/valve/save/x.exe`, `HC/VALVE/SAVE/QUICK.SAV` (true); `read`: a good pair gives its line and parts with lower-case names, a `.sav` with another magic, an oversize `.sav`, a `.bmp` with no `.sav`, a config of binary bytes and a name of another entry are `unusable`, a file only of unusable things gives no line; `apply`: `halt` is called before the first `writeFolder` (record the order), the entries are written in order, a config is merged over what is stored (a text the file lacks stays), a `writeFolder` that rejects for the second entry leaves the first written and the second's settings and everything after untouched and the error rethrown, an entry with only a config writes settings and no folder. Run `files()`, `read()` and `apply()` through a ZIP round trip (`makeZip` and `readZip` of `wasm/shell/web/zip.js`, skipped with a message when the submodule is not checked out) so that the names survive.
- [ ] **Step 2: Run** `node --test wasm/test/data-files.test.mjs`. Expected: FAIL, the module is not found.
- [ ] **Step 3: Implement** `createDataFiles` in the signatures above.
- [ ] **Step 4: Run** the test and `node --test "wasm/test/*.test.mjs"`. Expected: all pass.
- [ ] **Step 5: Commit** `Half-Life: export and import of the saved games and stored settings of all the menu entries, over a store`.

---

### Task 3: The real store over IDBFS's IndexedDB (Half-Life)

**Files:**
- Create: `wasm/web/idb-store.js`
- Test: `wasm/test/idb-store.test.mjs`

**Interfaces:**
- Consumes: `saveStore(id)` (`saves.js`), the shell's `launchChrome`, `serveFolder` (`wasm/shell/tools/lib/chrome.mjs`).
- Produces: `createIdbStore({ indexedDB = globalThis.indexedDB, now = () => new Date() }): store` as Task 2 defines it. `available()` is `Boolean(indexedDB)`. `list()` uses `indexedDB.databases()`; when that function is missing it opens each id's database without a version and, if the open had to create it (an `upgradeneeded` event), aborts and deletes it, so a database is never left behind by looking. `readFolder(id)`: opens `saveStore(id)` without a version, reads every record of `FILE_DATA` whose key starts with `<saveStore(id)>/` and whose value has `contents` (a directory record has `mode` with the directory bits and no `contents`), returns `{ name: key.slice(prefix.length), bytes: contents }`; a missing database is `[]`. `writeFolder(id, files)`: opens `saveStore(id)` with version 21, making `FILE_DATA` (no key path) and its index `timestamp` (not unique) when the database is new, then one readwrite transaction that puts `{ timestamp: now(), mode: 33206, contents: bytes }` at `<prefix>/<name>` for each file, resolving when the transaction completes and rejecting when it aborts.

- [ ] **Step 1: Write the failing test** `idb-store.test.mjs` (skipped with a message when the submodule or Chrome is missing): start the harness, serve a folder with `wasm/web` and a page that imports `idb-store.js`; in the page, with synthetic data: `readFolder('hc')` of a browser with no database is `[]` and afterwards `indexedDB.databases()` still has none; after `writeFolder('hc', [a.sav, a.bmp])` the database `/emupedia-half-life-saves/hc` has version 21, the store `FILE_DATA`, the index `timestamp`, keys `/emupedia-half-life-saves/hc/a.sav` and `.../a.bmp`, values with `mode` 33206, a `Date` timestamp and the bytes; `readFolder('hc')` returns the two names and bytes; a database made by hand in IDBFS's shape with a directory record is read without it; a second `writeFolder` with the same name replaces it and keeps the others; `list()` is `['hc']`, also with `indexedDB.databases` deleted from the page; a `writeFolder` whose transaction aborts (a value that cannot be cloned) rejects and leaves the old records.
- [ ] **Step 2: Run** `node --test wasm/test/idb-store.test.mjs`. Expected: FAIL, the module is not found.
- [ ] **Step 3: Implement** `createIdbStore`.
- [ ] **Step 4: Run** the test and the whole suite. Expected: all pass.
- [ ] **Step 5: Commit** `Half-Life: the saved games of every entry read and written in IDBFS's own format in IndexedDB`.

---

### Task 4: How to play for a canvas game (shell)

**Files:**
- Modify: `web/bar.js`, `web/gamekeys.js`, `tools/gamekeys-test.mjs`, `tools/stage-check.mjs`, `web/style.css` (only if a style is missing)

**Interfaces:**
- `keys` provider (`gamekeys.js`): an optional `code(key): string` (the `KeyboardEvent.code` that names the key's picture, `''` for none); `checkKeysProvider` accepts it when it is a function and says `code: a function is needed` otherwise.
- `bar.js`: the How to play row appears when `gameKeysOn()` (as well as today's conditions), and the view `howto` draws, for a game with a provider and no INI remapping, `howToGameKeysHtml()`: for each group of `groupActions(gameKeys.actions)` a `<section class="how-sec"><h3>GROUP</h3><ul class="how-keys">` with a `keyRow` for each action that has keys in `keysByAction(gameKeys.read(), gameKeys.actions, gameKeys.label)` (one cap for each key: `capCode(code, label)` with `code = gameKeys.code?.(key)` when it is not empty, else `capText(label)`; the text is the action's label); a Mouse section when `gameKeys.mouse` has buttons: `<ul class="how-list">` with `<li><b>BUTTON LABEL</b><span class="what">ACTION LABEL</span></li>` for each button that has an action; then `menu.howTo?.more?.(kit)` (the same kit as today); then a page section for a canvas game: the sentence about where the bar is (the one the DOS page section has), a row with the F11 key and "Fullscreen (or the button of the game bar)", and, when `core.askLeave`, a `how-note` saying that closing or reloading the page (Ctrl+W, F5, the cross of the tab) asks first and that in fullscreen Ctrl+W does nothing. It has no scaler shortcut. Nothing is drawn for an action with no key, a binding to a command that is not an action, or an empty group.

- [ ] **Step 1: Write the failing tests.** `gamekeys-test.mjs`: a provider with `code: () => 'KeyW'` is valid, one with `code: 5` throws a message containing `code`. `stage-check.mjs` with the fake provider of `BUILD_KEYS` (give it a `code(key)` that maps `w` to `KeyW`, `UPARROW` to `ArrowUp` and `MOUSE1` to `''`): the top list has a How to play row; its view has a section per group that has a bound action, in the order of `GROUPS`; the row of `+forward` has an `img.cap` for W and one for the up arrow and the text `Move forward`; a key with no code is `span.cap.cap-text`; an action with no key and a binding to a command that is not an action are not drawn; the Mouse section lists `Left mouse button` with the action label; after the fake's bindings change and the view is opened again the new key is there; the panel text has no `scaler`, `renderer` or `Num /`; with `askLeave` off the Ctrl+W note is not drawn; a provider without `code` draws text caps only; a game with no provider keeps today's How to play (the Raptor compare).
- [ ] **Step 2: Run** both scripts. Expected: the new checks FAIL.
- [ ] **Step 3: Implement** the provider check, the row condition and `howToGameKeysHtml()`; the caps use the existing `capCode`, `capText`, `keyRow` (move them below `howToHtml` only if they must be reachable).
- [ ] **Step 4: Run** both scripts and the Raptor compare of Global Constraints. Expected: all pass, "the same".
- [ ] **Step 5: Commit** `Bar: How to play for a game with its own key provider, from the bindings as they are now`.

---

### Task 5: The words of a canvas game, the separator, the empty export (shell)

**Files:**
- Modify: `web/bar.js`, `web/canvas-shell.js`, `tools/stage-check.mjs`

**Interfaces:**
- `bar.js`: `TEXTS.askLeave` (Raptor's sentence, which `describeInterface` now takes from `T.askLeave`; Raptor's rows and text stay as they are), `TEXTS.nothingToExport` (`'There is nothing to export yet: this browser has no saved games or settings of the game.'`), shown with `core.toast(T.nothingToExport, 4000)` when `data.files()` answers with an empty list in `exportData`; `describeVideo` pushes its `sep` only when `menu.video` or the sub-pixel toggle is there to follow it.
- `canvas-shell.js`: gives `barOptions.texts = { video: 'How the picture is shown: how large the game draws it, the screen effects and the brightness.', interface: 'How the page looks around the picture: the FPS counter, the UI Scale of the game bar and these menus, whether the game bar stays visible, and whether closing the page asks first.', ...options.bar?.texts }`.

- [ ] **Step 1: Write the failing checks** in `stage-check.mjs`: for a canvas shell the hover texts of the Video and User Interface rows (the `help` that `ROWS`/the row's `title` gives; read what the existing checks read for a row's help) contain none of `scaler`, `renderer`, `scanline`, `widescreen`; `options.bar.texts.video` overrides; the Video list of a canvas shell with no `menu.video` ends with a row that is not a `sep`; Export data with a `data.files()` that answers `[]` makes the toast `nothing to export` appear and starts no download (count `a[download]` clicks); the Ask before closing help of a canvas shell with `bar.texts.askLeave` is that text, and without it is Raptor's.
- [ ] **Step 2: Run** `node tools/stage-check.mjs`. Expected: the new checks FAIL.
- [ ] **Step 3: Implement** as in Interfaces.
- [ ] **Step 4: Run** `node tools/stage-check.mjs` and the Raptor compare. Expected: all pass, "the same".
- [ ] **Step 5: Commit** `Canvas shell: words of its own, no dangling separator in Video, and a message for an empty export`.

---

### Task 6: The mapping-table audit (shell)

**Files:**
- Modify: `tools/stage-check.mjs`

**Interfaces:**
- Consumes: `createCanvasShell` with the options a full game gives: `picture`, a fake `keys` provider with mouse buttons, a `data` object, `menu.game` with `rows: (d, ui) => ui.dataRows(d)`, `volumes`, `forget`.

- [ ] **Step 1: Write the check** `the rows of a full canvas game are the rows of the mapping table`: open the panel and read the top list and each section's rows (the `ROWS`, `open`, `back` helpers): top `Game`, `Video`, `Sound`, `Controls`, `User Interface`, `How to play`, `About`; Game: `Export data`, `Import data…`, `Forget data`; Video: `Picture size`, `Effects`, `Brightness`; Sound: `Master`, then the game's volumes; Controls: `Redefine keyboard keys`, `Redefine mouse buttons`; User Interface: `FPS counter`, `UI Scale`, `Vertical volume slider`, `Bar position`, `Minimal game bar`, `Minimal bar corner`, `Keep game bar visible`, `Ask before closing the page`; and none of `Scaler`, `Scale`, `Renderer`, `Frame rate`, `Sub-pixel scroll`, `Shape`, `Widescreen filler`, `Steer with`, `Capture mouse`, `Touch controls` anywhere. Read the exact labels of the existing sections from the existing checks and from a run before fixing the expected lists, and say in the check which rows are "not built" by the table.
- [ ] **Step 2: Run** `node tools/stage-check.mjs --only="mapping table"`. Expected: FAIL only where a row of the table is missing or an excluded one is there; fix the expectation if the code is right and the list was wrong, the code if a row is missing.
- [ ] **Step 3: Run** the whole `node tools/stage-check.mjs`. Expected: all pass.
- [ ] **Step 4: Commit** `Stage check: the rows of a full canvas game against the mapping table of the design`.

---

### Task 7: Half-Life wires it up, and publishes the key pictures

**Files (Half-Life repository):**
- Modify: `wasm/web/key-names.js`, `wasm/web/engine-keys.js`, `wasm/web/shell-config.js`, `wasm/web/app.js`, `wasm/pack-web.mjs`, `NOTICE.md`, `wasm/shell` (submodule), `docs/` (repacked)
- Test: `wasm/test/key-names.test.mjs`, `wasm/test/engine-keys.test.mjs`, `wasm/test/shell-config.test.mjs`, `wasm/test/pack-shell.test.mjs`

**Interfaces:**
- `key-names.js`: `codeOf(name: string): string`, the `KeyboardEvent.code` that names the picture of an engine key: a letter or digit key is `KeyX` / `DigitN`, `F1`..`F12` themselves, the names of `OTHERS` reversed (`SHIFT` is `ShiftLeft`, `CTRL` `ControlLeft`, `ALT` `AltLeft`, `KP_*` the `Numpad*` they are), mouse names and unknown names `''`. `engine-keys.js`: the provider has `code: codeOf`.
- `shell-config.js`: `halfLifeShell({ ..., data })` adds `bar.data`, `bar.menu.game = { value: () => '', help: 'Saved games and settings: export them, bring them back in another browser, or forget them.', rows: (d, ui) => ui.dataRows(d) }`, `bar.menu.howTo = { more: (kit) => <a section with a row whose cap is Esc and whose text is "The game's menu (and it lets go of the mouse)"> }`, and `bar.texts.askLeave` (the Half-Life words: "On (the default): while the game runs, closing or reloading the page (Ctrl+W, F5, the cross of the tab) makes the browser ask first, so one wrong key does not lose the game you are in; and where the browser lets a page stop it (in fullscreen, in Chrome and Edge) Ctrl+W does not close the page at all. Off: no question, and Ctrl+W closes the page at once. Kept in this browser, and in Export data.").
- `app.js`: a module-level `let saves = null` set where `createSaves` is made; `data = createDataFiles({ store: createIdbStore({}), settings: { read: (id) => readStored(id), write: (id, texts) => writeStored(id, texts) }, halt: () => { settings?.halt(); saves?.halt(); } })` passed to `halfLifeShell`.
- `pack-web.mjs`: `shellFiles(dir)` also returns every file under `keys/` of the shell's web folder (`keys/NAME.svg`), and the pack test's fake shell has a `keys` folder whose files are copied (its existing `keys/A.svg` is now in the list), and the real-shell test expects `keys/A.svg` and `keys/W.svg` in the closure. `NOTICE.md`: the credit line of the shell's README for the key drawings (Kai Noack, public domain).

- [ ] **Step 1: Write the failing tests.** `key-names.test.mjs`: `codeOf('w')` `KeyW`, `codeOf('5')` `Digit5`, `codeOf('F3')` `F3`, `codeOf('UPARROW')` `ArrowUp`, `codeOf('SHIFT')` `ShiftLeft`, `codeOf('KP_5')` `Numpad5`, `codeOf('KP_PLUS')` `NumpadAdd`, `codeOf('SEMICOLON')` `Semicolon`, `codeOf('\\')` `Backslash`, `codeOf('MOUSE1')` `''`, `codeOf('nonsense')` `''`; for every name `engineKey(codeOf(name))` is that name for the names `engineKey` can give (`SHIFT`, `CTRL`, `ALT` included). `engine-keys.test.mjs`: the provider's `code('w')` is `KeyW`. `shell-config.test.mjs`: `halfLifeShell({ ..., data })` returns `bar.data` that object, a `bar.menu.game` whose `rows` calls `ui.dataRows`, `bar.texts.askLeave` containing `lose the game`, and a `bar.menu.howTo.more` that gives HTML with `Esc`. `pack-shell.test.mjs`: as in Interfaces.
- [ ] **Step 2: Run** `node --test "wasm/test/*.test.mjs"`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** all of it; move the submodule to the shell's commit of Task 6, `node wasm/pack-web.mjs`.
- [ ] **Step 4: Run** `node --test "wasm/test/*.test.mjs"`. Expected: all pass. Then serve with `node wasm/serve.mjs --port=8136` and look, in a headless Chrome (a throwaway script in the scratchpad), at Hazard Course: the Game section has Export data, Import data… and Forget data; How to play shows the keys with pictures (take a screenshot and read it); Export data after a quick save downloads a ZIP whose names are as in Global Constraints; record what you saw in the ledger.
- [ ] **Step 5: Commit** `Half-Life: Export data, Import data, How to play with the key pictures, and its own words`.

---

### Task 8: The round trip on the real engine (one-time)

**Files (Half-Life repository):**
- Create: `wasm/roundtrip-check.mjs`

**Interfaces:**
- Consumes: `createServer` of `wasm/serve.mjs`, `launchChrome` of `wasm/shell/tools/lib/chrome.mjs`.
- Produces: `node wasm/roundtrip-check.mjs --data=<the emupedia-data-halflife1 folder> [--keep=<folder for the ZIP>]`, printing `ok`/`FAIL` lines and exiting 1 on a failure. Its header says it is a one-time check that needs the game data and Chrome.

- [ ] **Step 1: Write** the script: Chrome 1 (its own profile): start Hazard Course, wait for it to run, make two saved games and a binding with console commands through the engine (the module is caught with a wrapper of `globalThis.Xash3D`, as the earlier spikes did), set a shell choice (`half-life.effect` to `grayscale`), wait for the page to store them, open the panel and Game, click Export data with downloads allowed into a temporary folder, find the ZIP and list its names. Chrome 2 (another fresh profile): open the page, start Hazard Course (so that a game is running), set the ZIP on `#pick-import` (`DOM.setFileInputFiles`), accept the confirm dialog (the page's own `confirm`, read its text and check that it names Hazard Course and the saved games), wait for the page to reload, then read IndexedDB and localStorage and check: the two saved games (`.sav` and `.bmp`) are in `/emupedia-half-life-saves/hc`, the stored settings of `hc` has the binding, `half-life.effect` is `grayscale`; start Hazard Course again and check with `Wasm_KeyBinding` that the key is bound and that the saved game file is in `/rodir/valve/save`. A third check: an import of a ZIP that holds only junk (`hc/valve/save/x.sav` that starts with other bytes) changes nothing and the page says nothing was usable.
- [ ] **Step 2: Run** `node wasm/roundtrip-check.mjs --data=../emupedia-data-halflife1.git`. Expected: every line `ok`. If a line fails, find the cause (systematic debugging), fix it in the task that owns the code with a test that fails first, and run again.
- [ ] **Step 3: Commit** `Half-Life: one-time check that an export imports into another browser on the real engine`.

---

### Task 9: Documentation, the last runs

**Files:** shell `README.md`; Half-Life `wasm/README.md` if it lists the page's files.

- [ ] **Step 1:** Document in the shell's README: the provider's `code(key)`, How to play of a game with a provider, `texts.askLeave`, the empty-export message, the canvas defaults of `texts.video` and `texts.interface`; in the Half-Life notes: the export's folders and names, that import replaces a saved game of the same name, that the page's writers are stopped for it, and the one-time round trip.
- [ ] **Step 2:** Run every shell script (`picture-size-test`, `canvas-video-test`, `gamekeys-test`, `volumes-test`, `native-test`, `page-test`, `sdl-audio-test`, `sdl-pointer-test`, `sdl-fullscreen-test`, `pointer-test`, `stage-check`), the Raptor compare, and `node --test "wasm/test/*.test.mjs"` in Half-Life. Expected: all pass, "the same".
- [ ] **Step 3: Commit** `README: How to play of a canvas game, the new texts and the data of Half-Life`; in Half-Life move the submodule to it, `node wasm/pack-web.mjs`, commit `Half-Life: the shell with its documentation` when `docs/` or the pointer changed.

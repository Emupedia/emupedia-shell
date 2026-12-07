# Step 4: export and import, How to play, the key pictures and the wording, for a game with its own canvas

Part of `2026-12-07-games-with-their-own-canvas-design.md` (step 4 there: "Data and the rest"). That document says what the step must do; this one decides what it left open, after reading the shell's code and a spike on the real engine's storage (2026-12-07).

## Intent

The owner wants every Emupedia game in EmuShell with most of what the shell offers. Half-Life has the bar, the volumes, key rebinding and the screen settings. Left from the list: saves and settings that can be taken to another browser (Export data, Import data), a How to play that shows the keys as they are set now, the key pictures it needs, and a settings panel whose words fit Half-Life and not Raptor. About and Forget data were done in step 1.

## Goals, non-goals

- Export data and Import data in the Game section: one ZIP with the saved games and the stored settings of all four menu entries (the fifth, Deathmatch, is disabled and has none), and the choices of the page. Done when a full export from one Chrome profile imports into a fresh one on the real engine and the saved games and keys are there.
- How to play for a canvas game, drawn from the provider's live bindings with the key pictures, and the mouse buttons.
- The key pictures (`web/keys/`, 98 files, 584 KB) are in the Half-Life pack.
- The words: a canvas game's Video and Interface help texts do not talk about a scaler, a renderer, scanlines or the widescreen filler, and Ask before closing does not talk about a mission. Raptor's words and rows do not change (the Raptor compare).
- Every row of the mapping table of the main design is there or marked not built (a check lists the rows of a Half-Life shell against it).
- Not in this step: exporting the downloaded game files (up to 170 MB, kept on purpose), merging two browsers' saves in other ways than below, a settings-only export.

## Findings

- The shell already has the machinery (`bar.js`): `data` with `available()`, `files()` (may answer with a promise), `importable(name)`, `read(entries)` giving `{ lines, later, parts, unusable }`, `apply(parts)`, `accept`, `edition()`; a ZIP writer that stores files as they are (no compression) and a reader; the settings of the page (every localStorage key `half-life.*`) go into the same file as `half-life-web-settings.json`; after an import the page restarts (`core.reload()`). Raptor uses it, so a saved game of the same name is replaced and others stay there.
- Half-Life's saved games are in IndexedDB, a database for each menu entry, made by the engine's IDBFS: the database `/emupedia-half-life-saves/<entry>`, version 21, one object store `FILE_DATA` with no key path and an index `timestamp`; each file is one record whose key is the full path (`/emupedia-half-life-saves/hc/spike1.sav`) and whose value is `{ timestamp: Date, mode: 33206, contents: Uint8Array }`. A saved game is two files: `NAME.sav` (it starts with the letters `JSAV`; about 110 KB) and `NAME.bmp` (a picture, starting with `BM`; about 323 KB). Only the running entry's folder is in the engine's memory, so the other entries are read from IndexedDB directly.
- The stored settings of an entry are one localStorage item `emupedia-half-life-settings/<entry>`: JSON of `valve/config.cfg` and `valve/opengl.cfg` as the engine wrote them, and a `version` (`settings.js`).
- An import while a game runs would be undone by the page itself: it writes the engine's settings again when the page closes (`pagehide`, `settings.keep`), and a pending save pass (`saves.changed`, `syncfs`) removes from the database what the engine's memory does not have. Both have to be stopped first (Forget data already stops the settings with `halt()`).
- How to play in the shell (`howToHtml`) is Raptor's page: the mouse picture with Raptor's colours, steering, a page section with the scaler shortcuts. Its pieces (`capCode`, `keyRow`, the styles of `.how-sec`, `.cap`) are what a canvas game's version draws with. The key pictures are found by `asset('keys/NAME.svg')` with the name made in code, which the pack cannot follow, so they are not published.
- Some words in the panel are Raptor's: `TEXTS.video` (the scaler, the renderer), `TEXTS.interface` (the widescreen filler), and the help of Ask before closing ("so one wrong key does not end the mission"). `options.texts` replaces those in `TEXTS`; the help of Ask before closing is written in `describeInterface` and cannot be replaced yet.

## Approaches

Where import puts the saved games:
1. Into the IndexedDB databases directly, in IDBFS's own format (above), then the page reloads. Works for every entry whether or not it is running, needs nothing from the engine, and the format was read from the real engine. It ties the page to IDBFS's record shape, which `forgetEverything` and `saves.js` already depend on (the database names).
2. Held aside and put into the engine's file system by `restoreFirst` at the next start of that entry. Does not depend on the record shape, but needs a place to hold the files, a rule for when they are applied, and a second path to test.
Chosen: 1. The record shape is a few fields, it is checked against a database the engine made (a test reads one the real engine wrote), and the round trip on the real engine is the end-to-end proof.

How a saved game of the same name is treated: as Raptor does. A saved game with the same name is replaced and the others stay (the engine's rotating quick saves are only names). The alternative, making the entry's folder exactly the file's, would lose the saves that are not in the file. The question lists what is replaced.

## The design

**The ZIP.** For each entry that has something: `<entry>/valve/save/<name>.sav` and `.bmp` for the saved games, `<entry>/valve/config.cfg` and `<entry>/valve/opengl.cfg` for the stored settings (the engine's own text), and the shell's `half-life-web-settings.json`. The folders have the game's own names so that one can be unpacked into a native Half-Life folder. File name `half-life-save-data-YYYYMMDD.zip` (the shell's). With nothing to export the shell says so (a toast) instead of doing nothing.

**Reading** (`wasm/web/data-files.js` in the Half-Life page): for each entry of `GAMES`, the database is opened only if it exists (`indexedDB.databases()`; a database is never made just to look), every record under its folder is read, and the stored settings are read from localStorage. The reading and the writing go through a small store object (`readFolder(entry)`, `writeFolder(entry, files)`), so the logic is tested with a store in memory and the real one with a real browser.

**Importing.** `importable(name)` accepts exactly `<entry>/valve/save/<file>.sav|.bmp`, `<entry>/valve/config.cfg` and `<entry>/valve/opengl.cfg` of the entries in `GAMES` (any case). `read(entries)` checks each file: a `.sav` starts with `JSAV` and is at most 8 MB, a `.bmp` starts with `BM` and is at most 4 MB and has its `.sav`, a config is text of at most 64 KB; what fails is `unusable`. `lines` says, for each entry, how many saved games and whether the keys and settings come, and that a saved game of the same name is replaced. `apply(parts)` first stops the page's writers (`settings.halt()` and a new `saves.halt()` that makes `changed()` and `flush()` do nothing), then writes each entry's saved games in one transaction (so an entry is all or nothing), making the database in IDBFS's format when the entry has none, then merges the entry's config texts into its stored settings (a helper `settings.js` exports, with the version of the page), and returns; the shell then reloads the page. A failure is the shell's "This browser would not keep the data".

**How to play for a canvas game.** The shell draws it when the game has a `keys` provider (the row is there today only for an INI game): a section for each group of the provider's actions, a row for each action that has a key (the key pictures, one for each key bound, and the action's label), a Mouse section with the provider's buttons and what each does, and a page section for a canvas game (the bar and where it is, fullscreen, Esc lets go of the mouse, Ctrl+W in fullscreen when Ask before closing is on, no scaler shortcuts). It is drawn when the view opens, so it shows the bindings as they are. The provider gets an optional `code(key)`: the `KeyboardEvent.code` of a key of the game (Half-Life: the reverse of the table of `key-names.js`) or `''`, which is drawn as a text key.

**The key pictures.** `pack-web.mjs` adds `web/keys/*` to what it copies of the shell when the entry reaches `bar.js` (it always does); the pack test lists some of them. The Half-Life `NOTICE.md` gets the credit line the shell's README has for them.

**The words.** `createCanvasShell` gives the bar defaults of its own for a canvas game (`texts.video`, `texts.interface`, and a new `texts.askLeave` that `describeInterface` uses, with Raptor's sentence as the default), overridden by `options.bar.texts`. The Video section stops ending with a separator when nothing follows it. The Half-Life page words Ask before closing as "so one wrong key does not lose the game you are in".

**The audit.** A browser check builds the Half-Life shell options of the page (with a provider and data) and lists the rows of every section against the mapping table of the main design; rows that are not built (Capture mouse, scaler, renderer, frame rate, sub-pixel scroll, shape, widescreen filler, touch, steering) are absent, the others are there.

## Tests

Routine and self-contained: the logic of `data-files.js` with a store in memory (the ZIP names, `importable`, `read`'s checks and lines, `apply`'s order and its stopping of the writers, a failing store); `settings.js`'s helper; `saves.js`'s `halt`; the key code table and its reverse; the pack with the key pictures; in the shell, checks for How to play of a canvas game (sections, caps, text keys, live changes), for the empty-export toast, the words and the separator; the adapter of the real IndexedDB in a headless Chrome with synthetic records (its test starts the shell's Chrome harness); the audit above; the Raptor compare after every change of `bar.js`, `dom.js`, `core.js` or `style.css`. One-time, with the game data: the round trip, two Chrome profiles, Hazard Course, a saved game and a rebinding made in the first, exported, imported in the second, and read back there.

## My calls (the owner has not decided these)

1. Raptor's rule for a saved game of the same name (replace it, keep the others), not an exact copy of the file.
2. IndexedDB in IDBFS's format, not a held-aside import.
3. The Half-Life ZIP has one folder for each entry, named as the game's own.
4. No compression in the ZIP (the shell's writer): a saved game is about 430 KB, thirty of them about 13 MB.
5. A toast instead of silence for an empty export (Raptor gets it too).
6. The canvas shell's own default words, with `options.bar.texts` over them.
7. The Video section's separator is dropped when nothing follows it (this closes a minor of step 3).

## Left to the builder

- Whether `indexedDB.databases()` is missing in a browser (Firefox before 126, an old Safari): then the database is opened without a version and dropped again if it had to be made.
- The exact sentences of the new texts, the look of the canvas How to play (it uses the styles that are there).
- How the stored settings helper and the running entry's `createSettings` share their reading and writing of the item.

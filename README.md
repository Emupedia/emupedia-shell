# Emupedia Shell (EmuShell)

> [!IMPORTANT]
> ## 🤖 Slopcoded with AI, from start to finish
>
> **EmuShell was made with AI, from the first line to the last.** The page and its menus, the renderers, the ports of the pixel-art scalers, the keyboard, mouse and
> touch input, the tools and every word of this documentation were written by an AI (Claude, through Claude Code), with a human giving the directions and trying out
> the results. It was **slopcoded**: it was not written by hand and has not had a human code review. It works in the checks it was given, in the six games that use
> it, but read it with that in mind.
>
> **Not AI work:** the algorithms the scalers are ports of (their authors are in [`native/scalers/NOTICE.md`](native/scalers/NOTICE.md)),
> `tools/cleanedge-original.glsl`, `tools/sameboy/`, nipplejs (`web/vendor/`), the key drawings (`web/keys/`, see [Licence](#licence)) and the Emupedia logo.

EmuShell is the page around a recompiled game: the picture with its scalers and renderers, the game bar and its settings, keyboard, mouse and touch input. A game
adds it as a git submodule, gives it its own menu rows, texts and data, and keeps only what is its own. Games that use it:

- [emupedia-game-raptor](https://github.com/Emupedia/emupedia-game-raptor): Raptor: Call of the Shadows, a DOS game with a 320x200 picture, through `createShell`. The first user.
- [emupedia-game-half-life1](https://github.com/Emupedia/emupedia-game-half-life1): Half-Life 1, on the Xash3D FWGS engine built to WebAssembly, a game that draws its own canvas,
  through `createCanvasShell` ([below](#games-with-their-own-canvas)).
- [emupedia-game-tyrian](https://github.com/Emupedia/emupedia-game-tyrian): Tyrian 2.1 (freeware), on OpenTyrian compiled to WebAssembly, with a 320x200 picture, through `createShell`. Its keys are the game's
  own, given to the bar as a provider (`bar.keys`), where Raptor's are an INI file.
- [emupedia-game-quake2](https://github.com/Emupedia/emupedia-game-quake2): Quake II, on Yamagi Quake II built to WebAssembly as Qwasm2 (by Gregory Maynard-Hoare), a game that draws its own canvas,
  through `createCanvasShell` ([below](#games-with-their-own-canvas)). Its keys are the engine's own bindings, given as a keys provider (`keys`).
- [emupedia-game-halo1](https://github.com/Emupedia/emupedia-game-halo1): Halo: Combat Evolved (the original Xbox game), on OpenCE, its decompilation, built to WebAssembly, a game that draws its own canvas in a worker,
  through `createCanvasShell` ([below](#games-with-their-own-canvas)). Its keys are the engine's own, given as a keys provider (`keys`). The page cannot read a canvas that a worker draws, so it has no screen effects.
- [emupedia-game-future-cop-lapd](https://github.com/Emupedia/emupedia-game-future-cop-lapd): Future Cop: L.A.P.D., on future_rust_cop, a native Rust port that recompiles the original game's program, built to WebAssembly, a game that draws its own canvas,
  through `createCanvasShell` ([below](#games-with-their-own-canvas)). Its keys are the game's own, given as a keys provider (`keys`).

**Try it live**, with nothing to install: [Raptor](https://emupedia.net/emupedia-game-raptor/) (its shareware episode), [Tyrian](https://emupedia.net/emupedia-game-tyrian/) (the freeware Tyrian 2.1),
[Half-Life 1](https://emupedia.net/emupedia-game-half-life1/) (its menu has Hazard Course, the Uplink and Day One demos and Half-Life: Retail; Deathmatch is not there yet),
[Quake II](https://emupedia.net/emupedia-game-quake2/) (the game and its two mission packs, The Reckoning and Ground Zero; the game files are downloaded once and kept in the browser; multiplayer is not there yet),
[Halo: Combat Evolved](https://emupedia.net/emupedia-game-halo1/) (the campaign, and multiplayer with friends in their browsers; its maps are downloaded as they are needed and kept in the browser) and
[Future Cop: L.A.P.D.](https://emupedia.net/emupedia-game-future-cop-lapd/) (the missions, with their movies and sound; it needs Chrome or Edge 137 or newer; menu music and gamepads are not there yet).

![EmuShell's settings panel, open at Video, over a running mission](screenshots/settings.png)

*The settings panel over a running game: renderer, frame rate, shape, scale, scaler, effects (the scanlines and the screen effects) and brightness, each with its explanation. The game bar is
along the bottom.*

![EmuShell's touch controls on a phone](screenshots/touch.png)

*On a phone: a virtual joystick wherever the thumb lands, Fire and the game's other buttons at the right, Esc and Pause at the left.*

The pictures show Raptor: Call of the Shadows (shareware), a game by Cygnus Studios published by Apogee; its art is theirs and is not part of EmuShell. Likewise Half-Life is Valve's and its engine here is Xash3D FWGS (after Unkle Mike's Xash3D): neither is part of EmuShell. Tyrian was made by Eclipse Software and published by Epic MegaGames, and is freeware since 2004; OpenTyrian is its open-source port: neither is part of EmuShell either. Quake II is id Software's (published by Activision); its engine here is Yamagi Quake II, which Qwasm2 ported to WebAssembly: neither is part of EmuShell. Halo: Combat Evolved was made by Bungie and published by Microsoft; its engine here is OpenCE, a decompilation of the Xbox game: neither is part of EmuShell. Future Cop: L.A.P.D. was published by Electronic Arts; its engine here is future_rust_cop, a native Rust port which this page builds for the browser: neither is part of EmuShell.

Plain ES modules: nothing to build or bundle for the page.

## What it does

- **Picture:** a 320x200 paletted screen on a 2D canvas, WebGL, WebGL 2 or WebGPU; pixel-art scalers, grouped by family (Scale2x (EPX), Scale3x, MMPX and MMPX Advanced, Scale2k/3k/4k, AdvInterp, Scale2xPlus, Scale2xSFX/3xSFX, ScaleFX, xBR (2x, 3x, 4x), Edge 2x/3x, xBRZ, SABR, Super-xBR, DDT, cut, HQ2x/3x/4x and their Smart versions, LQ2x/3x/4x, ScaleHQ, Eagle,
  the 2xSaI family, 2xPM, 2xSaL, xSoft, OmniScale and SameBoy's other scalers, Reverse AA, RotSprite, cleanEdge (with the settings of its page), Super 2x, Ultra 2x, DES 2x, Bilinear+, Bicubic, Lanczos 3, FSR 1, FXAA, Depixelizing Pixel Art); scanlines and aperture grille; screen effects on top of the scaler (SameBoy's CRT, Flat CRT, LCD and Monochrome LCD, zfast CRT, a dot mask, Phosphor, TV, Bevel, Retro, Bead, a dot matrix, Neon, Emboss, Kuwahara, FXAA, FSR 1, grey, the Game Boy and Super Game Boy greens); shapes, widescreen filler,
  brightness, frame rate counter; lighter settings on a phone that cannot keep up.
  The Scaler list of the settings is grouped by family (one row for each: it opens the scalers of that family). Where each scaler comes from, how they are related, what each does with the same picture and which ones EmuShell does not have: [`docs/scaler-family.html`](docs/scaler-family.html) (open it in a browser).
- **Game bar and settings:** capture mouse, widescreen, shape, volume, fullscreen; a settings panel with Game, Video, Sound, Controls, User
  Interface, How to play and About; UI Scale, bar position, minimal bar; export and import of saves and settings; key and mouse button remapping.
- **Input:** keyboard and mouse as a DOS PC gives them, pointer lock (asked for with raw movement, `unadjustedMovement`, where the browser has it: Chrome on Windows
  otherwise can turn the view suddenly by a fast move, and the OS's own acceleration is left out), and touch controls (virtual joystick, buttons, an on-screen keyboard). While the game
  runs, closing or reloading the page by accident (Ctrl+W, F5, the cross of the tab) makes the browser ask first; in fullscreen, where Chrome and Edge hand a page
  every shortcut but F11, Ctrl+W does not close it at all. *Ask before closing the page* in the settings turns this off. (A page cannot stop Ctrl+W in an ordinary
  tab: the browser keeps it for itself.)
- **A game with its own canvas (Half-Life 1, Quake II, Halo, Future Cop):** the same game bar and settings around a game that draws itself and reads its own keyboard and mouse: the game's own
  volumes, Redefine keyboard keys, Brightness, the screen effects and the GPU scalers for a smaller picture, export and import of saved data, without the 320x200 picture, input and touch code. See
  [Games with their own canvas](#games-with-their-own-canvas).

## One interface, two entry points

Every game that uses EmuShell gets the same page around it: the game bar, the settings panel (Game, Video, Sound, Controls, User Interface, How to play, About), the remapping of keys and
mouse buttons, Export data and Import data, the same words, icons and key pictures. The aim is one interface for every game: a row that means the same in two games has one label, one icon and one
help text, and a game shows only the rows it can honour. What a game gives the shell differs, so there are two entry points:

| | `createShell` (`shell.js`) | `createCanvasShell` (`canvas-shell.js`) |
|---|---|---|
| For | A game with a 320x200 8-bit picture and DOS input: Raptor, Tyrian | A game that draws its own canvas and reads its own keyboard and mouse: Half-Life 1 (Xash3D), Quake II (Yamagi Quake II), Halo (OpenCE), which are Emscripten and SDL games (SDL2, and SDL3 in Halo), and Future Cop (future_rust_cop), which is Rust with `wasm-bindgen` |
| What the game gives the shell | Its WebAssembly module: the picture (`_wasm_get_fb`, `_wasm_get_pal`) and where to send keys and the pointer (`_wasm_key_event`, `_wasm_pointer_event`) | Its canvas, which is moved into the stage, and as options what it can do: sizes, volumes, key bindings |
| Who draws the picture | The shell (`video.js`): the scalers, the renderers, scanlines, effects, shapes, the sub-pixel scroll | The game. The shell asks it for a size (Scale), puts an effect over its canvas (`display.js`), gives it a shape (`aspect.js`) and a brightness |
| Who reads the input | The shell: `input.js` (set 1 scancodes, the pointer lock, Steer with) and `touch.js` | The game. The shell keeps the bar's own keys from it (`native.js`), keeps the Capture mouse of the bar if it is asked to (`capture.js`) and asks the browser for the keys in fullscreen |
| Remapping | The game's INI file (`bar.ini`, `bar.remap`: Raptor), or a keys provider (`bar.keys`: Tyrian) | A keys provider that the game answers live (`keys`) |
| Sound | `shell.sound.attach(audio)` | The SDL kit (`sdl: true`), or `shell.sound.attach(audio)` without SDL (Future Cop), and the game's own volumes as a list (`volumes`) |
| Code the page downloads | 35 modules, about 860 KB of source | 24 modules, about 290 KB of source; the code of the scalers and effects (about 510 KB more) loads only when one is chosen |

They are separate in what the game side is, and one in what the player sees. Neither calls the other. `createShell` itself imports none of the canvas side or the SDL kit (a game may take a part, as Tyrian takes `volumes.js`); a page that uses
`createCanvasShell` downloads none of the picture, input or touch code, and the scaler code only when a scaler or effect is chosen (the size of the code is the reason there are two entry points and not one with a switch). Both build the same stage, core, bar and page:

```
 the game's page
    | createShell(options)                           | createCanvasShell(options)
    v                                                v
 +----------------------------------------------------------------------------------------------------+
 | shared: core.js (the elements of the stage, the choices kept as <id>.name), store.js, prefs.js,    |
 |   dom.js (the stage and the settings model), bar.js (the game bar and the settings panel),         |
 |   page.js (fullscreen, volume and mute, Ask before closing, the end message), pointer.js,          |
 |   zip.js (Export and Import), gamekeys.js, cap-files.js and keys/ (How to play), ini.js, keymap.js |
 +----------------------------------------------------------------------------------------------------+
    |                                                |
    v                                                v
  the game side of a 320x200 game:                   the game side of a game with its own canvas:
    video.js (and the renderers, scalers,              native.js (the frame counter, the bar's keys
    effects), input.js, touch.js                         kept from the game), canvas-video.js, display.js,
                                                       capture.js, volumes.js, sdl/
```

**How the panel knows what a game can do.** `dom.js` holds the settings model: real controls, hidden, with fixed ids (`#scaling`, `#scale`, `#shape`, `#renderer`, `#effect`, `#brightness`, `#gamma`,
`#picturesize`, `#control`, `#touchmode`, `#fpsshow` and the rest). `bar.js` builds the panel from them and never asks which entry point made them: a row is built for each control it finds, and a
section is listed when it has a row. The stage of `createShell` has the whole model; the stage of `createCanvasShell` has a smaller one (`buildStage` with `canvas`: no 320x200 canvas, no
scanlines, no steering) and the controls for what the game gave (`canvasVideoModel` for `picture`, `aspect` and `light`, `volumeControls` for `volumes`). What makes a control work is the entry point's own
(`video.js` and `input.js` on one side; `canvas-video.js`, `capture.js`, `volumes.js` and `native.js` on the other). The label of a row decides its icon (`ICON_OF` in `bar.js`), and its help text comes with the control or from `TEXTS`
there, so the same row is the same to the player in every game.

The same row in both kinds of game:

| Row | `createShell` | `createCanvasShell` |
|---|---|---|
| Renderer | A choice of the 2D canvas, WebGL, WebGL 2 and WebGPU | The name of what the game draws with, read only, or a choice of the game's renderers (`picture.renderer`) |
| Frame rate | Original, Smooth 60, Smooth 120, or the rate of the screen | The game's own choices, the rate of the screen last (`picture.frameRate`) |
| Aspect ratio | 4:3, 16:10 (square pixels), Stretch to fill | 4:3, 16:10, 16:9, 21:9, Stretch to fill (`aspect`) |
| Scale | The multiple of 320x200 that the scaler makes, 2x to 8x | The fraction of the window the game draws at, 1x, 0.5x, 0.33x, 0.25x, each with the resolution it gives (`picture`) |
| Scaler | The scalers of the 320x200 picture | For a smaller Scale: Pixelated, or any GPU scaler of the same list (`scaler-runner.js`; FSR 1 is `fsr-shader.js`), with `picture` |
| Scanlines, Sub-pixel scroll | Yes | No: the game draws at the size of the window |
| Effects | Scanlines, and the screen effects over the scaler | The screen effects over the game's canvas |
| Performance mode | None (the page falls back to lighter settings by itself on a phone that cannot keep up) | A switch at the end of Video, for a game that has screen effects: it turns off the effect, the Scaler and the Widescreen filler, which copy the game's picture on every frame |
| Brightness, Gamma | Brightness, a filter on the picture | Brightness, a filter on what shows, or the game's own Brightness and Gamma (`picture.light`) |
| Master volume | The bar's | The bar's, set on the game's sound by the SDL kit |
| The game's own volumes | Rows that the game builds in `bar.menu.sound` (Raptor), or `volumes.js` called by the game (Tyrian) | A list (`volumes`): a slider for each, which can follow the game's own screen (`volumesWatch`) |
| Steer with | Yes | No |
| Touch controls (a list in Controls: Show controls, a separator, the game's own rows) | Show controls, Joystick sensitivity and the on-screen keyboard | Show controls of the model, and the rows that the game builds in `bar.menu.touch` |
| Controls: Mouse controls, Keyboard controls, Touch controls, Gamepad controls, in that order, each a list of its own (a list that has nothing in it is not there) | Yes: Steer with first, then the lists | Yes; Gamepad controls is the game's own (`bar.menu.gamepad`) |
| Keyboard controls (the game's own rows, a separator, Redefine keyboard keys) | The INI file, which it writes (Raptor), or the game's provider (Tyrian) | The game's provider, at once, and the rows that the game builds in `bar.menu.keyboard` |
| Capture mouse, Capture mouse on click, Raw input (Controls, Mouse controls) | `input.js` locks the pointer and keeps the two settings (`<id>.autocapture`, `<id>.rawinput`) | With `capture`: the game locks it, the shell keeps the button and the two settings (`capture.js`) |
| Mouse controls (a list in Controls: the game's own rows, Raw input, Capture mouse on click, a separator, Redefine mouse buttons) | The mouse buttons of the INI file or of `keys`, and what `input.js` keeps | The mouse buttons of `keys`, `capture`, and the rows that the game builds in `bar.menu.mouse` |
| FPS counter | The frames the page produced | The pictures the game drew |
| Widescreen filler | Yes | With `aspect` |
| How to play | The keys as they are in the INI file or the provider, on key pictures, and the game's own sections | The keys as they are bound in the provider, on the same key pictures, laid out in the same way |
| Saved Data, Forget data, Ask before closing, UI Scale, Bar position, Minimal bar, About | The same | The same |

A page with several games under one `id` (Half-Life's four menu entries) uses one shell, and tells it with `refreshVolumes()` that another game has started.

**Not one yet.** What stands between the two today, so that a change to the interface can be made once:
- The game side of the API: a module with exports, or a canvas with options. A game that is neither (a paletted picture of another size, or a picture with its own canvas that the shell should still scale) fits neither as it is.
- Two routes of remapping in `bar.js`: the INI file and the provider. The INI file could be wrapped as a provider.
- `createShell` has no `volumes` option: Raptor's volume sliders are controls of its own `stage.model` with rows that it builds in `bar.menu.sound`, and Tyrian calls `volumes.js` itself.
- Two stages made from one template: `buildStage` with `canvas` takes the lines of the picture's stage and model that a canvas game has no use for, by their ids (`dom.js`).
- Brightness and the starting values of rows that are alike (Raptor 115% and a filter; a canvas game 100%, or its own).

**Adding a game.** A game of a kind that exists changes nothing in the shell: it gives the options of that kind and its own rows (`bar.menu`, `stage.model`). A game of a new kind gets an entry point of its own that
assembles the shared parts, as `createCanvasShell` does, not a copy of the shell and not a row in `bar.js` that is about one game. A row that means what another row means takes its label, so that it has
its icon and help text; a new row goes in `bar.js` with an icon and a help text, built only when its control is in the model. `tools/raptor-reference.mjs` shows that Raptor's page has not changed and
`tools/stage-check.mjs` runs the rows of a game with its own canvas, each in Chrome.

## Using it

```sh
git submodule add https://github.com/Emupedia/emupedia-shell.git shell
```

Serve the submodule's `web/` folder as `shell/` next to the game's page (copy it there when you pack the site). The page links the style sheet and has a
`<main>`; the shell appends its stage to it:

```html
<link rel="stylesheet" href="shell/style.css">
<main> <!-- the game's own loader, if it has one --> </main>
<script type="module" src="host.js"></script>
```

```js
import { createShell } from './shell/shell.js';

const shell = createShell({ id: 'mygame', /* options below */ });
// load the module and put the game's files into it, then:
shell.show();
shell.attach(module);                   // the picture and the input are the module's
shell.sound.attach(audio);              // optional: { setVolume(0..1), setMuted(bool), unlock(), ctx }
shell.start();
module.callMain([]);
// when it ends:
shell.stop();
shell.showEnd('Game ended', textTheGameLeft);
```

`shell` also has `el` (the stage's elements), `prefs` (`get`, `set` under the `id`), `store` (IndexedDB: `loadAll`, `put`, `remove`, `clear`), `log`,
`toast`, `storageProblem(error)`, `bar.refresh()`, `video` and `running`.

### Options of createShell

| Option | What it is |
|---|---|
| `id` | Prefix of what the browser keeps: `localStorage` `<id>.name`, IndexedDB `<id>-wasm`, the export file `<id>-web-settings.json`. |
| `stage` | `label` (of the picture), `model` (HTML of the game's own settings controls), `about` (its About block), `soundHint`, `storageHint`, `texts` (new titles and helps by element id, see `applyTexts` in `dom.js`). |
| `picture` | `field: [left, width]`: the columns the sub-pixel scroll moves. |
| `bar.menu` | `game` (`value`, `help`, `rows(d, ui)`), `mouse` (`rows(d, ui)`: the game's own rows at the top of Mouse controls, in Controls: its sensitivity, its mouse filter ...), `keyboard` (`rows(d, ui)`: the game's own rows at the top of Keyboard controls, in Controls: its on-screen keyboard ...), `gamepad` (`help`, `rows(d, ui)`: the list Gamepad controls, in Controls, which is there only when the game gives it), `views` (by name), `video(d, ui)`, `master` (props of the Master row), `sound(d, ui)`, `soundValue(ui)`, `option(select, option, ui)`, `after(select, d, ui)`, `top(d, ui)`, `howTo` (`keyboard(kit)`, `middle(kit)`, `more(kit)`), `icons` (row label to icon name; the icon that a game names for its About row, `bar.about.label`, is the Game section's too, and the generic invader is the Game section's only for a game that names none, or one that is not in the table of icons, and a game can name one for `Game` itself). |
| `bar.remap` | `keys`: `[[iniKey, label, scancode, help]]`; `mouse`: `{ buttons: [[iniKey, label, default]], actions: [[value, label, help]] }`. |
| `bar.ini` | The game's INI file: `available()`, `text()`, `write(text)`. |
| `bar.data` | Export and import: `available()`, `files()` (the files' names may have folders, `entry/valve/save/x.sav`), `importable(name, path)` (`name` is the last part of the path inside the ZIP file, `path` all of it with slashes: a game with flat files looks at the name, one with folders at the path), `read(entries)` (each `{ name, path, bytes }`) giving `{ lines, later, parts, unusable }`, `apply(parts)`, `accept`, `edition()`. An export with no files says so in a toast (`texts.nothingToExport`); `files()` may set `notes` (an array of sentences) on the array it returns, for what it could not put in, which the bar says after the download (or instead of that toast); a `files()` that rejects is told in a toast, and an `apply()` that rejects (with anything, even null) in an alert. |
| `bar.about` | `label`, `help`, `prepare(element)` of the game's About view. |
| `bar.texts` | Wording that should speak of the game: see `TEXTS` in `bar.js`. |
| `steering` | `current()` (`'0'` keyboard, `'1'` mouse), `set(value)` giving whether the running game changed at once. |
| `touch` | `fire()` giving a scancode, `buttons` (at most two of `{ name, label, aria, key() }`), `label` of their group, `top: [x, y]` (the stick's full deflection). |
| `forget` | `confirm` (the question), `clear()`. |

A settings panel row is an object: `{ kind: 'go' | 'toggle' | 'action' | 'opt' | 'range' | 'info' | 'note' | 'grp' | 'sep', label, value, help, act }`.
`ui` has the helpers the shell makes its own rows with (`selectRow`, `toggleRow`, `sliderRow`, `goRow`, `choiceRow` ({ label, value, help, choices() }: a row that opens a list of choices that the game keeps itself, each { label, help, checked, set() }, made at once, the list staying with the mark moved), `dataRows`, `restartRow`, `open`, `render`,
`closePanel`, `arm`, `armed`, `disarm`, `sel`, `chosen`). A game says that something it shows has changed with a `refresh` event on its control.
The shell sets the size of a slider (a `range` row, whether made with `sliderRow` or written by hand): every slider of a page has the same label column (7em, or as wide as the page's longest
label, at most 9em) and the same icon column, so all start and end at the same place in every game. A name longer than the column ends in an ellipsis, so that it does not take the slider's room,
and the bubble of the row has the whole name (and the row's `help`, if it has one). A row needs no class for that, and a slider row without an icon gets an empty one beside rows that have one.

### What the module exports

| Exports | Used for |
|---|---|
| `_wasm_get_fb`, `_wasm_get_pal` | The 320x200 8-bit screen and its 6-bit VGA palette. Required. |
| `_wasm_key_event(scancode, down)`, `_wasm_pointer_event(relative, x, y, buttons)` | Set 1 scancodes; a 640x200 pointer, as the DOS mouse driver has it in mode 13h. Required. |
| `_wasm_scale_input`, `_wasm_scale_run`, `_wasm_scale_factor`, `_sc_depixel_*` | The C scalers of `native/scalers/` (compile `scalers.c` and `depixel.c` into the module). Needed by the 2D canvas and Depixelizing. |
| `_wasm_interp_enable`, `_subpixel`, `_follow`, `_render`, `_hud`, `_mask`, `_shift`, `_phase`, `_layer`, `_recover`, `_info` | Optional: pictures between the game's own steps, and the sub-pixel scroll. Without them those two settings are greyed out. |
| `_wasm_touch_stick`, `_wasm_touch_playing`, `_wasm_touch_text` | Optional: the joystick, whether it is in use, whether a text field is active. |
| `HEAPU8`, `stackSave`, `stackRestore` | Emscripten runtime methods the shell reads. |

### Depixelizing in a worker

```sh
node tools/build-depixel.mjs --out=<folder>
```

Needs the Emscripten SDK (`EMSDK`, default `C:\emsdk`). Put the `depixel.js` it writes next to `depixel-worker.js` in the site (`shell/depixel.js`).
Without it the Depixelizing choices run on the page's own thread.

## Games with their own canvas

`createShell` is for a game with a 320x200 8-bit picture. A game that draws its own canvas and reads its own keyboard and mouse (Half-Life 1, in [emupedia-game-half-life1](https://github.com/Emupedia/emupedia-game-half-life1), Quake II, in [emupedia-game-quake2](https://github.com/Emupedia/emupedia-game-quake2), and Halo: Combat Evolved, in [emupedia-game-halo1](https://github.com/Emupedia/emupedia-game-halo1), all three Emscripten and SDL games; and Future Cop: L.A.P.D., in [emupedia-game-future-cop-lapd](https://github.com/Emupedia/emupedia-game-future-cop-lapd), a Rust one without SDL)
uses `createCanvasShell` from `canvas-shell.js` instead. It builds the same stage, game bar, settings panel and page around the game's canvas, and imports none of the picture,
scaler, renderer, DOS input or touch code, so the page downloads none of it.

```js
import { createCanvasShell } from './shell/canvas-shell.js';

const shell = createCanvasShell({ id: 'mygame', canvas, sdl: true, /* options below */ });
shell.show();                           // the stage (the game's loader is the game's to hide); the game's canvas is in it
shell.start();                          // the frame counter runs and the game's canvas has the keyboard
// start the game's module: its picture, keyboard, mouse and pointer lock are the game's own
shell.stop();                           // when it ends
```

| Option | What it is |
|---|---|
| `id`, `database`, `mount`, `stage`, `bar`, `forget` | As for `createShell`. `stage.model` and `bar.menu` add the game's own settings in the same way. |
| `canvas` | The game's canvas (required). It is moved into the stage's frame, made focusable, and sized to fill it. |
| `volumes` | The game's own volumes: `[{ id, label, help, dflt (0 to 100), get(), set(v) }]`. Each gets a slider in the Sound section under the master volume, set from `get()` when the shell is made, and `set(v)` is called as it moves (`volumes.js`). |
| `volumesWatch` | For a game that moves its own volumes (a screen of its own with the same sliders): the ms between two reads of the volumes' `get()` while the game runs, from `start()` to `stop()`. A slider that the game moved is told so to the settings panel, whose rows then follow; nothing is sent back to the game. |
| `keys` | A game that keeps its own key bindings (Half-Life 1's engine: a key does one command) gives a provider, and Controls gets Redefine keyboard keys and, with `mouse`, Redefine mouse buttons (shape below). |
| `picture` | A game that can be told the size to draw its picture at, `{ size(width, height) }`, gets Scale in the Video section (below). `size` is called with whole numbers of CSS pixels: the box of the picture (the frame's, or the part of it that the Aspect ratio gives it) over the divisor. A game that draws at device resolution multiplies by `devicePixelRatio` itself (Xash3D's `width` and `height` do), so its own Full is the box times the ratio. It may say so with `density` (`() => number`: the pixels it draws for each one it is asked for, `devicePixelRatio` for such a game, 1 when left out), which the Scale labels use to say the resolution each size gives for the window as it is now, "0.5x (960×540)" (the plain label while the frame has no box), and `min` (`{ width, height }`: the smallest size it can draw, 320x200 for Xash3D, which, asked for less, draws at a size of its own; a Scale that would ask for less asks for the smallest of the shape of the window, and its label says that size). It may also have `renderer` (a name, a row of the Video section that shows it and cannot be opened; or, for a game that can draw in more than one way, `{ choices: [{ value, label, help }], dflt, set(value) }`: the row then opens, the choice is kept in the preferences as `renderer`, and `set` is called when the player picks another), `frameRate` (`{ choices: [{ value, label, help, display? }], dflt, set(value) }`: the Frame rate row, with the slowest choice first and the display rate last, as Raptor's list has them; the choice that follows the screen has `display: true`, and its name says the rate of the screen once the game runs, "Display rate (144 fps)", as Raptor's does, read from the animation frames by `display-rate.js`; the choice is kept as `<id>.framerate`, and `set` is called when the game is up and at every change) and `light` (`{ brightness: { dflt, get(), set(percent) }, gamma: { ... } }`: the game's own Brightness and Gamma, from 0 to 100, which replace the brightness filter; `get()` answers the game's own number or null, and `shell.refreshVolumes()` reads them again). |
| `aspect` | `true` for a game with `picture`: the game has an Aspect ratio (below): its row, the bar's Aspect ratio and Widescreen filler buttons, and Widescreen filler in User Interface. |
| `capture` | `true` for a game that locks the pointer itself (an SDL game does, when it wants the mouse for looking around): the bar keeps the Capture mouse button and Controls gets Capture mouse on click (`capture.js`). On (the default), the game's own requests for the lock go through and a click on the game captures the mouse; off, they are held back and only the button captures it. Every lock is made with raw movement (`requestRawPointerLock`) where the browser has it, unless Raw input (Mouse controls) is off: it asks for the ordinary lock then (`unadjustedMovement: false`). Raw input is kept as `<id>.rawinput`, on by default; a game that keeps the setting itself (the engine's `m_rawinput`) gives `capture: { raw: { get(), set(on) } }` instead of `true`, and its value is the one that counts (`get` answers `null` while it cannot, and the page's setting is used then; what the page keeps follows the game's, so that the next start has what the game said last). |
| `fullscreenKeys` | The keys the browser is asked to give the game in fullscreen (Keyboard Lock): `['Escape']` unless the game says otherwise. A game played with Ctrl and a letter adds `KeyW`, `KeyT` and `KeyN`, the letters the browser keeps for tabs and windows. |
| `sdl` | `true` for an Emscripten and SDL2 game: installs the SDL kit (below), and the shell's master volume and mute are set on the game's sound. Call it before the game starts. |
| `frames` | `() => number`, for a game whose WebGL context the page cannot watch (it draws on a thread of its own, from a canvas whose control was handed to it): the game's own running count of the pictures it has drawn. The FPS counter is then the frames counted between two readings a second apart, and the canvas's `getContext` is left alone. |
| `effects` | `false` for a game with no screen effects. The shell copies the game's canvas to draw an effect, and a canvas whose control went to a thread of its own gives the main thread no pixels (`drawImage`, `texImage2D`, `createImageBitmap` give transparent black, `captureStream` no frames), so the effect would draw black over the game. With `false` the Video section has no Effects row, no display is made, and a saved effect is ignored; Brightness, a filter of the canvas as it is shown, still works. Widescreen filler and the GPU scalers read the canvas in the same way and are not for such a game either. |

The settings panel lists only what the game has. A game with its own canvas has no steering or keys of an INI file, so its first list is the game's own section (if
`bar.menu.game` gives one), Video (Effects and Brightness, and Scale and Scaler with `picture`), Sound, User Interface and About; Controls and How to play appear when the model has
something to put in them. The stage has no Capture mouse,
Widescreen filler or Aspect ratio button unless the game asks for them (aspect, capture: with capture the shell keeps the button and Controls, Capture mouse on click); otherwise the game owns the pointer lock. Keys typed in the bar and its panel, and the release of the mouse button over them, are stopped on the stage
before they bubble up to `window`, where an SDL game listens, so that they do not move the player.

**The keys provider** (`web/gamekeys.js` has the logic and the check of the shape; the screens are drawn by `bar.js`). The bar's own Redefine keys for a DOS game reads an INI file; this one asks
the game itself, and a change applies at once:

```js
keys: {
  actions: [{ id: '+forward', label: 'Move forward', group: 'Movement', help: '…', icon: 'up' }],   // what a key can do (icon: a name of the shell's table, drawn on each of its rows); the array may be filled in when the game has its own list
  slots: 2,                                  // keys shown for an action (an action with more keys shows them all, and an empty row to add another; with 1, a game that keeps one key an action, there is no such row)
  mouse: { buttons: [{ key: 'MOUSE1', label: 'Left button', icon: 'mouseL' }] },       // optional: Redefine mouse buttons, each button takes one action from a list
  live: true,
  available() { return true; },              // optional: false until the game has its actions (Controls has no keys rows meanwhile)
  fromEvent(event) { return { key: 'w' }; }, // { key } for a key press, or { refused: 'why' } (the bar says why and keeps waiting)
  label(key) { return 'W'; },                // what a key is called on the screen
  code(key) { return 'KeyW'; },              // optional: the KeyboardEvent.code that names the picture of a key in How to play ('' for none: a text key)
  read() { return { w: '+forward' }; },      // { key: action id } now, for every key the game knows
  bind(key, id) {},                          // the key does that action (null: nothing); may throw when the game cannot take the key
  reset() {},                                // the game's own defaults
}
```

A click on a row waits for the next key, and that key (and its release) goes to the bar and not to the game. A key does one thing: a key another action had is taken from it, and the
screen says so. Esc leaves the wait, and Leave this key empty clears the row.

**How to play** of a game with a provider is drawn from it when the view opens, so it shows the bindings as they are, laid out as Raptor's is: a Mouse section with a picture of the mouse, each button in
the colour of what it does (a colour goes to an action, the first four in the order of the buttons; a button that does nothing is grey; the wheel colours the middle part when the middle
button does nothing) and a list of the buttons that do something with the same coloured dots, and the game's note under it (`bar.menu.howTo.mouseNote`, HTML); a game whose buttons cannot be changed gives no buttons in `keys.mouse` and says what the left, right and middle one do in `bar.menu.howTo.mouse`, which is drawn the same way; a Keyboard section with what the game
draws itself (`bar.menu.howTo.keyboard(kit)` answers rows: `kit.keysOf(action)` the keys now bound to an action, `kit.caps([[action, key], ...])` keys side by side as pictures (a place with none is left out), `kit.cluster({ up, down, left, right })` four places of `[action, key]` or nothing
drawn as the arrow keys of a keyboard, `kit.row(caps, text)`, `kit.capCode`, `kit.capText`; a pair of an action and a key that a cluster drew is not listed again below); then a section for each group
of the actions, a row for each action that has a key left (the key pictures of `web/keys/` where `code(key)` gives the code of a key, a text key where not; a mouse button is in the Mouse section and
not among the keys); what the game adds through `bar.menu.howTo.more(kit)` (HTML; `kit` has `capCode`, `capText`, `row` and `touchOff`, true when Show controls says never); and a page section: F11,
where the bar is, Controls, and, while Ask before closing is on, that closing or reloading the page asks first. Which picture shows which key is `web/cap-files.js` (`capFile(code)`, by
KeyboardEvent.code: a letter is its own file, `Comma` is `comma-lt`, the left and the right Shift are `shift` and `shift-right`, and so on); a key with no picture (the two tall Enters) is drawn as
text on a key of the same look. Pack `web/keys/` with the page (the files are named in code, which a pack that follows the imports does not see). The key drawings are Kai Noack's, see Licence.

**The words** of the bar that are about a game with a 320x200 picture and a scaler (the Video and User Interface hover texts, and the help of Ask before closing, which says "the mission") are
put right for a canvas game: `createCanvasShell` gives the bar `texts.video` and `texts.interface` of its own, and `bar.texts.askLeave` is the game's to word. `bar.texts` comes over all of them.

**Aspect ratio and Widescreen filler of a game with its own canvas** (`aspect` option; `aspect.js` has the choices, `canvas-video.js` the controls). 4:3 (original), 16:10, 16:9, 21:9 and Stretch to fill (last, as in Raptor's list; the start: the canvas is the whole
frame, as such a game always was), 4:3 (original), 16:10, 16:9 or 21:9, in the Aspect ratio row or by the bar's button, which goes through them. A shape keeps the canvas, and the screen effect over it,
at that shape in the middle of the frame (`.boxed` in `style.css`: the largest box of that shape, in the frame's own units, so the window and fullscreen need no more), and the game is asked to draw
at that size (`picture.size`, divided by Scale), so that nothing is drawn that is not seen. Widescreen filler fills the bars with a blurred copy of the game's picture: a video of its canvas
(`captureStream`) under it, made only while there are bars and the filler is on. Kept as `<id>.aspect` and `<id>.wide`. Raptor's Aspect ratio (it was called Shape) is `video.js`, with its three choices.

**Screen effects, Scale, Scaler and Brightness** (`canvas-video.js` has the controls and their texts, `display.js` draws the effects and the scaler, `picture-size.js` the sizes). Every game with its own
canvas gets Effects (Off and the 21 effects of `effect-shaders.js`, in four groups) and Brightness (50 to 200 percent, 100 by default, a CSS filter on the canvas that shows, none at 100).
With an effect chosen, `display.js` (imported then, with `effect-shaders.js`: a game whose player never chooses one downloads neither) puts a WebGL2 canvas over the game's, below the bar,
and in each animation frame copies the game's canvas into a texture and draws the effect. The game's context needs no change, but the game must draw from a `requestAnimationFrame`
loop (an Emscripten main loop does): a WebGL canvas that keeps no picture may not have it once the browser has shown it (Chrome leaves the previous one; another browser may clear it),
so the display asks for each of its frames from a timer, which puts its callback after the game's in every frame, whichever loop began first. The game's
canvas stays in the layout with the keyboard focus and the pointer lock but is not painted (`opacity: 0`) while the display shows, and the display takes no pointer events. With no effect
there is no display canvas and nothing is copied. The pixels of the game's canvas are the cells of an effect, so the effects that draw cells (the CRT, LCD and handheld ones) show
little when the game draws at the size of the window: that is what `picture` is for. With it the player also chooses how a smaller picture is enlarged, the Scaler: Pixelated (nearest, the browser's, the default), or one of the GPU scalers, family for family as the 320x200 game has them (the list is
taken from `dom.js`; the browser's other ways and Depixelizing, which is made on the processor, are left out). The same display runs them: FSR 1 at the size of the window with `fsr-shader.js`, the others with `scaler-runner.js`, loaded with their code the first time one is chosen, at the smallest size
they make that is at least the display's, smoothed down to it; cleanEdge has its settings. At 1x there is nothing to enlarge: only FSR 1 draws then, sharpening the picture. While a screen effect is on the effect draws the picture instead. With it the player chooses a Scale of 1x, 0.5x, 0.33x or 0.25x of the window, each label saying the resolution it gives ("0.5x (960×540)", as Raptor's Scale of 2x to 8x of its 320x200 picture does: "3x (960×600)"); the shell calls
`picture.size(width, height)` with the frame's box in CSS pixels over the divisor (no device pixel ratio in it: see the `picture` option), and the page calls `shell.picture.apply()` once the game is up (Full asks nothing until another size
was chosen). A game that takes the size of the window again when the window changes (the Xash3D engine does) is told again 100 ms after the frame's box stops changing. The smaller picture
is stretched with sharp pixels. The choices are kept as `<id>.effect`, `<id>.picturesize` and `<id>.brightness`. What an effect costs on a real graphics card is measured by the
one-time script `wasm/bench-effects.mjs` of the Half-Life page.

**Performance mode** (a switch at the end of Video; `canvas-video.js`, and `slow-watch.js` for the offer). Three things copy the game's picture on every frame: a screen effect, a Scaler (FSR 1 too, which sharpens at 1x), and the
Widescreen filler (a video of the canvas, `captureStream`, under it). With the mode on none of them runs: the display is hidden and loads nothing (a saved effect is not even downloaded), the filler's video is taken away, and the Effects,
Scaler and Widescreen filler rows are greyed, with their help saying why (they show the reason first, then what they said before). Aspect ratio, Scale and Brightness go on working: they do not copy the canvas. What was chosen is kept
(`<id>.effect`, `<id>.scaling`, `<id>.wide`) and comes back when the mode is turned off. It is off until the player turns it on, and is kept as `<id>.performance`. A game that gives `effects: false` (it has nothing to copy) has no
Performance mode row. A page that has an effect, a Scaler or the filler on is also offered it, in a toast that says where it is: when the animation frames stay under 30 a second (or under 45 and under half of the best second the page had) for five seconds
in a row while the game runs and the tab is shown. The offer is made once for the browser (`<id>.performancehint`) and never turns the mode on. The cost on one machine (an older NVIDIA laptop GPU, 1440x1080 canvas): the copy and the cheapest effect (Grey) take about 0.3 ms of the card
a frame, FSR 1 about 0.6 ms and CRT about 0.9 ms (timer queries on the display's own context); the filler costs more, as a second video of the canvas with a blur over it.

**A lost WebGL context** (a graphics driver reset, sleep, too many contexts on a page; Chrome's console says `CONTEXT_LOST_WEBGL`). The shell brings back what it draws itself, and turns no saved
choice off for it. The 320x200 picture goes on with the next renderer (WebGL 2, then WebGL, then the 2D canvas) and returns to the one in use when the browser gives a context back; a lost WebGPU
device is asked for again after 2 seconds, and left alone if it is lost once more within 30 seconds. The screen effects and the scaler of a game with its own canvas step aside until their context
returns; a context that stays lost is replaced by a new one when an effect or a scaler is chosen again. **A game's own canvas is the game's to bring back:** call `preventDefault()` on
`webglcontextlost` and make the textures, buffers and programs again on `webglcontextrestored` (or restart the renderer), or, where the engine cannot, stop and say so with `shell.showEnd` (its
message lies over anything a page has put over the picture, and it lets a captured mouse go). While a context is lost every compile and link answers no, and one can do so a few milliseconds before
`isContextLost()` says yes: take that for a fault of the shader only when the context is still there a moment later, as the shell does (it waits a second). To try it:
`canvas.getContext('webgl2').getExtension('WEBGL_lose_context')` gives `loseContext()` and `restoreContext()`.

**The SDL kit** (`web/sdl/`, used by `sdl: true`, taken from the Half-Life 1 page) makes three things right that an Emscripten and SDL2 game gets wrong in a browser:
- `audio.js`: the game's `ScriptProcessorNode` is made to ask the browser for buffers of 2048 frames and the game gets the two 1024-frame pieces it asked for, so a page that is busy for
  up to twice as long no longer leaves holes in the sound; the game's output goes through a `GainNode`, which is what the master volume and mute set.
- `pointer.js`: the game's pointer lock is asked for with `unadjustedMovement`. Chrome on Windows otherwise works the movement out from a cursor it keeps putting back in the middle of the
  window, and a fast move of a mouse that reports often arrives as single events of hundreds of pixels, which turn the view suddenly.
- `fullscreen.js`: a fullscreen request the game makes for its canvas alone is made for the frame, so that the bar stays.

## Limits

- `createShell`: the picture is 320x200: the scalers' sizes are fixed to it (`SC_MAXW`, `SC_MAXH` in C; `PICTURE_W`, `PICTURE_H` in the shaders).
- `createShell`: keys and the key names are those of a PC (set 1 scancodes).
- `createCanvasShell`: no renderers or scanlines, scalers only for a smaller Scale (the GPU ones, with `picture`), no touch controls of the shell's own (the game builds its rows and controls), the Capture mouse button only with `capture`, and a game's keys are remapped only through a `keys` provider (no INI file, no scancodes).

## Folders

| Folder | Contents |
|---|---|
| `web/` | What the site serves: `shell.js` (entry), `canvas-shell.js` (the entry for a game with its own canvas), `dom.js` (the stage), `bar.js`, `video.js`, `input.js`, `touch.js`, `page.js`, `native.js` (the frame counter and key isolation of a game with its own canvas), `volumes.js`, `canvas-video.js`, `display.js`, `display-rate.js` (the rate of the screen for the Frame rate list), `slow-watch.js` (whether the page has been running slowly, for the offer of Performance mode), `capture.js` (the mouse capture of a game that locks the pointer itself) and `picture-size.js` (the screen effects, Scale and Brightness of a game with its own canvas), `sdl/` (the SDL kit), the renderers and shaders (`effect-shaders.js` has the effects' GLSL, `effect-wgsl.js` their WGSL), `style.css`, `keys/` (keyboard key drawings), `vendor/` (nipplejs, MIT). |
| `native/scalers/` | The C scalers; `NOTICE.md` has their authors and licences. |
| `tools/` | `test.mjs` runs the tests that your change can affect (`node tools/test.mjs`; `--list` says which and why, `--all` runs every one and draws with Direct3D, as for players on Windows, where the everyday run uses Chrome's faster OpenGL: run `--all` before a release; a test runs again when a file that it read the last time changed, and `affected-test.mjs` is its test). The depixelizer's build, the checks of the scalers (and `pointer-test.mjs`, that of the pointer lock, and `capture-test.mjs`, that of the mouse capture of a game that locks the pointer itself, and `display-rate-test.mjs`, that of the reading of the screen's rate) and the generators of their tables; the tests of the game's-own-canvas parts (`aspect-test.mjs`, the shapes of the Aspect ratio, `cap-files-test.mjs`, which key picture shows which key, `volumes-test.mjs`, `native-test.mjs`, `page-test.mjs`, `low-power-test.mjs` (Performance mode and its offer), `season-test.mjs` (the logo of the bar, the minimal bar and About Emupedia: the Christmas one from December 20, December 19 in a leap year, to the end of the year, `web/season.js`), `sdl-*-test.mjs`, each `node tools/<name>.mjs`); `stage-check.mjs`, which runs the stage, the bar and `createCanvasShell` in Chrome; `raptor-reference.mjs`, which shows that a change of the shell leaves Raptor's page as it is; `lib/chrome.mjs`, their Chrome and static server (a Chrome with a window is started on a desktop object of its own on Windows, `lib/start-on-desktop.ps1`, so that it neither shows on the screen of the person running a check nor takes their keyboard focus; `own-desktop-test.mjs` shows that it is there and draws; `SHELL_CHECKS_SAME_DESKTOP=1` starts it on their desktop instead; it has no extensions, no component update and no background requests, so that a Chrome that is killed a few seconds after it starts leaves nothing in the Temp folder, which `chrome-temp-test.mjs` shows, and which every Chrome that a tool starts by itself must do too; no call to it waits for ever, so a check cannot hang: one that is not answered in five minutes (`callLimitMs`) fails, and a dialog that the check leaves open for a second is answered, the page that asks before it is left being left and a confirm cancelled, which `chrome-hang-test.mjs` shows). |
| `screenshots/` | The pictures of this README. |
| `docs/` | `scaler-family.html`: the lineage and history of the scalers, and those EmuShell does not have. `pages-deploy-on-docs-change.md`: for every port, how to have GitHub Pages deploy its site only when its own `docs/` changes. |

## Licence

GPL version 2 or later (`LICENSE`), as the code of several scalers requires (a few scalers whose source states no licence, or only a non-commercial one, are in all the same, on purpose: Scale2xSFX and Scale3xSFX, and the EPX variants B and C; their rows of `native/scalers/NOTICE.md` say so). The shaders of cut, 2xPM and Edge are GPL version 3 or later (not 2): a build that has them is conveyed under GPL version 3, which the "or later" of this project allows; hq2x, hq3x and hq4x are LGPL (`native/scalers/NOTICE.md`,
`native/scalers/COPYING.LGPLv3`). The keyboard key drawings (`web/keys/`: all 108 files of `single-keys-bordered/svg`, kept with the names they have there, version 1.1 of 2022-01-04) are from
Kai Noack's [Free Keyboard Graphics and Key Icons for Screencasts](https://github.com/q2apro/keyboard-keys-speedflips) (speedflips, 2014, public domain), who cut them from
[Computer keyboard US.svg](https://commons.wikimedia.org/wiki/File:Computer_keyboard_US.svg) on Wikimedia Commons (Incnis Mrsi, after Oona Räisänen's *Computer keyboard Danish layout*), public domain. The Emupedia logo is Emupedia's.

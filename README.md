# Emupedia Shell (EmuShell)

> [!IMPORTANT]
> ## 🤖 Slopcoded with AI, from start to finish
>
> **EmuShell was made with AI, from the first line to the last.** The page and its menus, the renderers, the ports of the pixel-art scalers, the keyboard, mouse and
> touch input, the tools and every word of this documentation were written by an AI (Claude, through Claude Code), with a human giving the directions and trying out
> the results. It was **slopcoded**: it was not written by hand and has not had a human code review. It works in the checks it was given, in the game it was taken
> from, but read it with that in mind.
>
> **Not AI work:** the algorithms the scalers are ports of (their authors are in [`native/scalers/NOTICE.md`](native/scalers/NOTICE.md)),
> `tools/cleanedge-original.glsl`, `tools/sameboy/`, nipplejs (`web/vendor/`), the key drawings (`web/keys/`, see [Licence](#licence)) and the Emupedia logo.

EmuShell is the page around a recompiled game: the picture with its scalers and renderers, the game bar and its settings, keyboard, mouse and touch input. A game
adds it as a git submodule, gives it its own menu rows, texts and data, and keeps only what is its own. First user:
[emupedia-game-raptor](https://github.com/Emupedia/emupedia-game-raptor) (Raptor: Call of the Shadows).

**[Try it live](https://emupedia.net/emupedia-game-raptor/)**: Raptor's shareware episode runs in the browser, with nothing to install.

![EmuShell's settings panel, open at Video, over a running mission](screenshots/settings.png)

*The settings panel over a running game: renderer, frame rate, shape, scale, scaler, effects (the scanlines and the screen effects) and brightness, each with its explanation. The game bar is
along the bottom.*

![EmuShell's touch controls on a phone](screenshots/touch.png)

*On a phone: a virtual joystick wherever the thumb lands, Fire and the game's other buttons at the right, Esc and Pause at the left.*

The pictures show Raptor: Call of the Shadows (shareware), a game by Cygnus Studios published by Apogee; its art is theirs and is not part of EmuShell.

Plain ES modules: nothing to build or bundle for the page.

## What it does

- **Picture:** a 320x200 paletted screen on a 2D canvas, WebGL, WebGL 2 or WebGPU; pixel-art scalers, grouped by family (Scale2x (EPX), Scale3x, MMPX and MMPX Advanced, Scale2k/3k/4k, AdvInterp, Scale2xPlus, Scale2xSFX/3xSFX, ScaleFX, xBR (2x, 3x, 4x), Edge 2x/3x, xBRZ, SABR, Super-xBR, DDT, cut, HQ2x/3x/4x and their Smart versions, LQ2x/3x/4x, ScaleHQ, Eagle,
  the 2xSaI family, 2xPM, 2xSaL, xSoft, OmniScale and SameBoy's other scalers, Reverse AA, RotSprite, cleanEdge (with the settings of its page), Super 2x, Ultra 2x, DES 2x, Bilinear+, Bicubic, Lanczos 3, Depixelizing Pixel Art); scanlines and aperture grille; screen effects on top of the scaler (SameBoy's CRT, Flat CRT, LCD and Monochrome LCD, zfast CRT, a dot mask, Phosphor, TV, Bevel, Retro, Bead, a dot matrix, Neon, Emboss, Kuwahara, grey, the Game Boy and Super Game Boy greens); shapes, widescreen filler,
  brightness, frame rate counter; lighter settings on a phone that cannot keep up.
  The Scaler list of the settings is grouped by family (one row for each: it opens the scalers of that family). Where each scaler comes from, how they are related, what each does with the same picture and which ones EmuShell does not have: [`docs/scaler-family.html`](docs/scaler-family.html) (open it in a browser).
- **Game bar and settings:** capture mouse, widescreen, shape, volume, fullscreen; a settings panel with Game, Video, Sound, Controls, User
  Interface, How to play and About; UI Scale, bar position, minimal bar; export and import of saves and settings; key and mouse button remapping.
- **Input:** keyboard and mouse as a DOS PC gives them, pointer lock (asked for with raw movement, `unadjustedMovement`, where the browser has it: Chrome on Windows
  otherwise can turn the view suddenly by a fast move, and the OS's own acceleration is left out), and touch controls (virtual joystick, buttons, an on-screen keyboard). While the game
  runs, closing or reloading the page by accident (Ctrl+W, F5, the cross of the tab) makes the browser ask first; in fullscreen, where Chrome and Edge hand a page
  every shortcut but F11, Ctrl+W does not close it at all. *Ask before closing the page* in the settings turns this off. (A page cannot stop Ctrl+W in an ordinary
  tab: the browser keeps it for itself.)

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
| `bar.menu` | `game` (`value`, `help`, `rows(d, ui)`), `views` (by name), `video(d, ui)`, `master` (props of the Master row), `sound(d, ui)`, `soundValue(ui)`, `option(select, option, ui)`, `after(select, d, ui)`, `top(d, ui)`, `howTo` (`keyboard(kit)`, `middle(kit)`, `more(kit)`), `icons` (row label to icon name). |
| `bar.remap` | `keys`: `[[iniKey, label, scancode, help]]`; `mouse`: `{ buttons: [[iniKey, label, default]], actions: [[value, label, help]] }`. |
| `bar.ini` | The game's INI file: `available()`, `text()`, `write(text)`. |
| `bar.data` | Export and import: `available()`, `files()`, `importable(name)`, `read(entries)` giving `{ lines, later, parts, unusable }`, `apply(parts)`, `accept`, `edition()`. |
| `bar.about` | `label`, `help`, `prepare(element)` of the game's About view. |
| `bar.texts` | Wording that should speak of the game: see `TEXTS` in `bar.js`. |
| `steering` | `current()` (`'0'` keyboard, `'1'` mouse), `set(value)` giving whether the running game changed at once. |
| `touch` | `fire()` giving a scancode, `buttons` (at most two of `{ name, label, aria, key() }`), `label` of their group, `top: [x, y]` (the stick's full deflection). |
| `forget` | `confirm` (the question), `clear()`. |

A settings panel row is an object: `{ kind: 'go' | 'toggle' | 'action' | 'opt' | 'range' | 'info' | 'note' | 'grp' | 'sep', label, value, help, act }`.
`ui` has the helpers the shell makes its own rows with (`selectRow`, `toggleRow`, `sliderRow`, `goRow`, `dataRows`, `restartRow`, `open`, `render`,
`closePanel`, `arm`, `armed`, `disarm`, `sel`, `chosen`). A game says that something it shows has changed with a `refresh` event on its control.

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

## Limits

- The picture is 320x200: the scalers' sizes are fixed to it (`SC_MAXW`, `SC_MAXH` in C; `PICTURE_W`, `PICTURE_H` in the shaders).
- Keys and the key names are those of a PC (set 1 scancodes).

## Folders

| Folder | Contents |
|---|---|
| `web/` | What the site serves: `shell.js` (entry), `dom.js` (the stage), `bar.js`, `video.js`, `input.js`, `touch.js`, `page.js`, the renderers and shaders, `style.css`, `keys/` (keyboard key drawings), `vendor/` (nipplejs, MIT). |
| `native/scalers/` | The C scalers; `NOTICE.md` has their authors and licences. |
| `tools/` | The depixelizer's build, the checks of the scalers (and `pointer-test.mjs`, that of the pointer lock) and the generators of their tables. |
| `screenshots/` | The pictures of this README. |
| `docs/` | `scaler-family.html`: the lineage and history of the scalers, and those EmuShell does not have. |

## Licence

GPL version 2 or later (`LICENSE`), as the code of several scalers requires (a few scalers whose source states no licence, or only a non-commercial one, are in all the same, on purpose: Scale2xSFX and Scale3xSFX, and the EPX variants B and C; their rows of `native/scalers/NOTICE.md` say so). The shaders of cut, 2xPM and Edge are GPL version 3 or later (not 2): a build that has them is conveyed under GPL version 3, which the "or later" of this project allows; hq2x, hq3x and hq4x are LGPL (`native/scalers/NOTICE.md`,
`native/scalers/COPYING.LGPLv3`). The keyboard key drawings (`web/keys/`) are from
Kai Noack's [Free Keyboard Graphics and Key Icons for Screencasts](https://github.com/q2apro/keyboard-keys-speedflips) (speedflips, 2014, public domain), who cut them from
[Computer keyboard US.svg](https://commons.wikimedia.org/wiki/File:Computer_keyboard_US.svg) on Wikimedia Commons (Incnis Mrsi, after Oona Räisänen's *Computer keyboard Danish layout*), public domain. The Emupedia logo is Emupedia's.

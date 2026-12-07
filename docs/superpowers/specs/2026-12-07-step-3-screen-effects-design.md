# Step 3: screen effects, picture size and brightness for a game with its own canvas

Part of `2026-12-07-games-with-their-own-canvas-design.md` (step 3 there). That document says what the step must do and the bar it has to meet; this one decides what it left open, after a spike on the real engine (2026-12-07).

## Intent

The owner wants Half-Life players to have "some CRT screen effects they can apply for a retro look", from the game bar. An effect needs a coarse picture to draw on: the game draws at the size of the window, so one cell of an effect is one screen pixel and the CRT mask, the LCD grid and the dot mask look like nothing or like noise. The step therefore also gives the player a Picture size (the game draws smaller and is stretched), and brightness.

## Goals, non-goals

- The 19 effects of `effect-shaders.js` work on Half-Life's picture, all listed, none hidden; those that need a coarse picture say so.
- A Picture size row: Full, Half, Third, Quarter of the window.
- A Brightness row.
- The bar of the spec: with an effect on, the 95th-percentile frame time at 1920x1080 is at most 1.15 times the one with effects off, and the average stays at 60 frames a second or more. A miss stops the step.
- Raptor shows no regression (the Raptor reference compare, at every commit that touches `bar.js`, `dom.js`, `core.js` or `style.css`).
- Not in this step: an effect pass inside the engine, Raptor's scalers, renderers or scanline overlay for Half-Life, an engine rebuild.
- Anti-goal: a player who touches none of the new settings pays nothing. Effects off and Full size means no display canvas, no copy, no filter and no command to the engine.

## Approaches

The effects: a display canvas of the shell over the game's canvas, fed from it each frame (decided in the spec, with the owner). The engine's own render pass is the fallback only on a new decision.

Picture size, what the spike showed on the real engine (Hazard Course, headless Chrome):
- The cvars `width` and `height` change the size of the engine's canvas at once while the game runs: no `vid_restart`, no rebuild, no change in frame rate. The page's CSS stretches the smaller canvas to the window. A size with another shape than the window stretches the picture, so the size is computed from the window's shape.
- A window resize makes the engine take the full window size again, ignoring the cvars. The shell has to re-apply the size after every change of the frame's box.
- `width 0` and `height 0` give 800x600, not the full window: the shell always sets explicit numbers.
- The engine writes `width` and `height` into `video.cfg`, a file the page does not keep (it keeps `config.cfg`), so the size does not come back by itself at the next start: the shell's own saved choice is the only memory.

Chosen, with the owner: the player picks a fraction of the window (Full, Half, Third, Quarter). A cell of an effect is then exactly 2, 3 or 4 screen pixels at any window size, so masks line up. The alternative, a height in pixels (270p, 360p, 540p, 720p), gives cells of fractional size in most windows (540p on a 1440p window is 1.33 pixels) and shimmering masks.

## The design

**Picture size.** The setting `picturesize` is 1, 2, 3 or 4 (the divisor), default 1, kept with the shell's other choices (`core.prefs`), the same for the four menu entries. The size sent to the game is the frame's box in device pixels (CSS size times `devicePixelRatio`) divided by the divisor, rounded. A game says it can take a size with a new option of `createCanvasShell`, `picture: { size(width, height) }`; without it the row is not built. The shell calls it when the game is up (`shell.picture.apply()`, which the page calls once the engine runs), when the choice changes, and after every change of the frame's box (a `ResizeObserver`, debounced, and fullscreen changes). Half-Life's adapter implements it with `width` and `height` through `engine.command`. The engine's own Video menu can still override a size; the shell takes it back at the next resize or change.

**The display canvas** (`web/display.js`, imported on demand the first time an effect is chosen, so a canvas game without effects loads nothing). A WebGL2 canvas in `#frame`, above the game's canvas and below the bar, `pointer-events: none`, sized to the frame's box in device pixels. Every animation frame, after the engine's own draw, the game's canvas is uploaded as a texture (nearest) and the chosen effect draws it with `glslEffect(name, true)` from `effect-shaders.js`: `uLogical` is the size of the game's canvas (its pixels are the cells), `uOut` the size of the display. The game's canvas stays in the layout and keeps the focus and the pointer lock, but is hidden by `opacity: 0` while the display shows. With the effect Off the display is hidden, its loop stops, the game's canvas shows and nothing is copied. An effect that does not compile on the card goes back to Off with a toast; a lost context makes the display again.

**Brightness.** A slider from 50 to 200 percent, default 100 for a canvas game (Raptor's default stays 115), as a CSS `filter: brightness()` on the canvas that shows: the display, or the game's own when no effect is on. At 100 there is no filter.

**The bar.** For a canvas game the Video section has: Picture size, Effects (a list of Off and the 19, no scanline row: the DOS scanline overlay is for the 320x200 picture), Brightness. The controls are in the model of a canvas game (`MODEL_CANVAS` of `dom.js` gains `effect`, `brightness` and a new `picturesize`); Raptor's model and rows are untouched. The option texts of a canvas game talk about what the effect does to the picture, not about a scaler or a renderer, and say, for the effects that draw cells (the CRT, Flat CRT, zfast, dot mask, phosphor, the TV and TV interlaced, LCD, monochrome LCD, bevel, retro, bead, dot matrix), that at Full size a cell is one screen pixel and a smaller Picture size shows them. The colour and painting effects (grey, the two Game Boy palettes, neon, emboss, kuwahara) carry no such warning.

**Measuring the bar.** One script, run once on a slow test machine (a visible Chrome window placed off screen, as before: an older laptop GPU, a wide display at 144 Hz), at 1920x1080, in Hazard Course from its start position with no input: frame times from `requestAnimationFrame` for 20 seconds each, with effects off and with each of the 19 at Full size, a few at Half and Third as well. It prints, per effect, the 95th percentile and the average against the bar. It needs the game data and a game page, so it is a one-time script (like the scaler comparisons), with the site and data paths as arguments.

## Tests

Routine and self-contained (no game data, no other repository):
- `node:test`: the picture size calculation (box, device pixel ratio, divisor, rounding, shape kept), the effect list with its texts.
- `tools/stage-check.mjs` additions, headless Chrome with a synthetic game canvas (WebGL2, a test pattern that changes each frame): an effect on changes the display's pixels and off does not copy (a counted `texImage2D`); the row appears only when the game gives `picture`; the game is asked for the right size at the start, after a change of the choice and after a change of the frame's box; brightness sets the filter and 100 removes it; a game that does not give `picture` has no Picture size row.
- Half-Life: the adapter sends `width` and `height`.
- The Raptor reference compare, as at every step.

The owner tries, with real input: the mouse in the game's menu at Half, Third and Quarter (the menu cursor must hit what it points at), the picture after leaving fullscreen, an effect with the pointer locked.

## My calls (the owner has not decided these)

1. The bar applies to each of the 19 effects, measured at Full size; a miss of any one stops the step and is reported with its numbers.
2. A smaller picture is stretched with sharp pixels (no smoothing), always: it is what the retro look is, and the display canvas reads the game's canvas with nearest pixels anyway.
3. Full, Half, Third and Quarter (no Sixth).
4. The game's canvas is hidden by `opacity: 0`, not `visibility`, because a hidden canvas cannot take the focus.
5. Defaults: Full, no effect, brightness 100.
6. The size is set only by the shell, whatever the in-game Video menu says.

## Left to the builder

- How the game's canvas is copied each frame (the context keeps no picture after it is shown): the copy in the same animation-frame turn after the engine's draw is the first to try; measure it against the others in the spec.
- How the engine returns to Full: an explicit size equal to the frame's box in device pixels, or a `resize` event (check at a device pixel ratio other than 1).
- That the mouse in the game's menu is right when the canvas is smaller than its CSS size.
- Whether a CSS filter on the game's canvas (no effect, brightness not 100) costs anything measurable.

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

**Picture size.** The setting `picturesize` is 1, 2, 3 or 4 (the divisor), default 1, kept with the shell's other choices (`core.prefs`), the same for the four menu entries. The size sent to the game is the frame's box in CSS pixels divided by the divisor, rounded. A game says it can take a size with a new option of `createCanvasShell`, `picture: { size(width, height) }`; without it the row is not built. The shell calls it when the game is up (`shell.picture.apply()`, which the page calls once the engine runs), when the choice changes, and after every change of the frame's box (a `ResizeObserver`, debounced, and fullscreen changes). Half-Life's adapter implements it with `width` and `height` through `engine.command`. The engine's own Video menu can still override a size; the shell takes it back at the next resize or change.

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

## Measured (2026-12-07)

On a slow test machine: an older NVIDIA laptop GPU through ANGLE and Direct3D 11 (the page's own renderer string), Chrome with a visible window placed off the screen, 1920x1080, Hazard Course idle at its start. The game keeps to about 72 frames a second (the engine's own cap), so a frame is 13.9 ms on a 144 Hz screen. Other programs use the same card, which adds noise. The script is `wasm/bench-effects.mjs` of the Half-Life page (one-time, it needs the game data).

- The frame times of the page are multiples of the screen's refresh (13.9 and 20.8 ms), so the 95th percentile of a run with nothing changed is one or the other, from run to run; five runs with no effect gave 20.9 ms every time. The ratio of the bar is then 1.00 or 0.67 for nearly everything. One run (15 s a condition) had three effects with an average under 60 frames a second (Monochrome LCD, Dot matrix, Emboss) while the runs with no effect around it ranged from 61 to 68; they did not come back in nine repeats of those three, with a run with no effect between each (averages 66 to 75, all within the bar), and the same effects pass in a run with a timer query. All 19 effects at Full size meet the bar.
- The timer query (`--gpu-time`) puts the card's time on the display's own work, the copy of the game's canvas and the effect's draw, each frame: it is the cost itself and does not move with the cadence. Medians at 1920x1080, in ms a frame: Grey 0.32, Game Boy green 0.34, Super Game Boy 0.34, Dot mask 0.40, Bead 0.45, Retro 0.53, Dot matrix 0.54 to 0.75, zfast 0.58, TV 0.66, TV (interlaced) 0.67, Emboss 0.67, Kuwahara 0.98, Phosphor 1.05, Monochrome LCD 1.14 to 1.5, Neon 1.52, Bevel 1.65, LCD 1.83, Flat CRT 2.22, CRT 2.45. The least of them is the copy. At Half and Third size the CRT is 1.35 and 1.32, the Dot mask 0.30 and 0.26, the LCD 0.96 and 0.91.
- At the game's own 72 frames a second all of this fits in the 13.9 ms of a frame. At a higher rate it would not all fit: at 144 frames a second a frame is 6.9 ms and the CRT's 2.45 ms is more than a third of it, so a game that is limited by the card, not by its own cap, could miss the bar with the heaviest effects on (`fps_max` of the engine raises the rate).

## Amended after the whole-branch review (2026-12-07)

- On the real engine at a device pixel ratio of 1.5 the engine's own Full was 1500x900 for a 1000x600 box: the engine's `width` and `height` are the size of its window in CSS pixels, and its canvas is that times the ratio. The first version sent the box times the ratio divided by the divisor, so Third gave 750x450 instead of 500x300 and Full after Third 2250x1350, 2.25 times the engine's own. The shell now sends the frame's box in CSS pixels over the divisor and leaves the ratio to the game (README, `picture` option); a change of the ratio alone therefore changes no number that the game is asked for.
- A change of the ratio with the same box (the window moved to another screen) makes no resize, so the display canvas, which is in device pixels, also listens to `matchMedia` on the resolution (`watchPixelRatio`).
- A saved effect started the display's frame loop before the game's, one frame behind it for the whole session; the display now asks for each of its frames from a timer, which puts it after the game's in every frame.

## My calls (the owner has not decided these)

1. The bar applies to each of the 19 effects, measured at Full size; a miss of any one stops the step and is reported with its numbers.
2. A smaller picture is stretched with sharp pixels (no smoothing), always: it is what the retro look is, and the display canvas reads the game's canvas with nearest pixels anyway.
3. Full, Half, Third and Quarter (no Sixth).
4. The game's canvas is hidden by `opacity: 0`, not `visibility`, because a hidden canvas cannot take the focus.
5. Defaults: Full, no effect, brightness 100.
6. The size is set only by the shell, whatever the in-game Video menu says.

## Left to the builder

- How the game's canvas is copied each frame (the context keeps no picture after it is shown): the copy in the same animation-frame turn after the engine's draw is the first to try; measure it against the others in the spec.
- How the engine returns to Full: an explicit size equal to the frame's box in CSS pixels (checked on the real engine at a ratio of 1.5, see Amended).
- That the mouse in the game's menu is right when the canvas is smaller than its CSS size.
- Whether a CSS filter on the game's canvas (no effect, brightness not 100) costs anything measurable.

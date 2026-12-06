# SameBoy's scaling shaders, unchanged

The shaders of [SameBoy](https://github.com/LIJI32/SameBoy) (`Shaders/`, commit `ea667ad79aa28409f034b1fd6da7304e1844750d`, 2 November 2026), as SameBoy has
them, with its licence (`LICENSE`: the Expat licence, "Copyright (c) 2015-2026 Lior Halphon"). They are the reference of the scalers of EmuShell that
come from SameBoy: `tools/scaler-gpu-check.js` runs them in WebGL 2 in the wrapper of `MasterShader.fsh` (the picture read in linear light, to the power
of 2.2; the result written with the power of 1 / 2.2) and counts the pixels that differ from the scaler of the page.

| SameBoy's shader | In EmuShell |
|---|---|
| `NearestNeighbor` | the page's own *Pixelated (nearest)* filter |
| `Scale2x`, `Scale4x` | *EPX (Scale2x)* at 2x and at 4x: the same pixels |
| `Bilinear`, `SmoothBilinear`, `Pixelated` | *Bilinear, linear light*, *Smooth bilinear*, *Sharp bilinear* (`sbbilinear`, `sbsmooth`, `sbsharp`) |
| `AAScale2x`, `AAScale4x` | *Anti-aliased Scale2x*, *Anti-aliased Scale4x* (`sbaa2x`, `sbaa4x`) |
| `OmniScale` | *OmniScale* (`omniscale`) |
| `OmniScaleLegacy`, `AAOmniScaleLegacy` | *OmniScale Legacy*, *Anti-aliased OmniScale Legacy* (`sblegacy`, `sbaalegacy`) |
| `HQ2x` | *HQ2x, SameBoy's version* (`sbhq2x`); it is close to the *HQ2x* of the page (hqx's) but not the same: one weight of it is changed, and its colour test and its linear light are SameBoy's own |
| `CRT`, `FlatCRT`, `LCD`, `MonoLCD` | *Effects*: *CRT*, *Flat CRT*, *LCD*, *Monochrome LCD* (`crt`, `flatcrt`, `lcd`, `monolcd`) |

SameBoy's four screen effects are here too, for `__effectCheck`: `CRT`, `FlatCRT`, `LCD` and `MonoLCD` are not scalers (they draw the screen one pixel of it at a time) and are in the *Effects* dropdown of EmuShell (`web/effect-shaders.js`), each instead of the scaler and on top of it. `MasterShader.metal` (the Metal version of the wrapper) is not here.

```js
await window.__sameboyCheck('webgl2', { sources: { Scale2x: '<text of Scale2x.fsh>' }, cases: [{ ours: 'epx', scale: 2, theirs: 'Scale2x' }] })
```

(See the comment before `__sameboyCheck` in `tools/scaler-gpu-check.js`; `__effectCheck`, before it, does the same for the four effects.)

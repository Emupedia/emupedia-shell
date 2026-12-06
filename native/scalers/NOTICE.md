# Pixel-art scalers

`scalers.c` holds C ports of the pixel-art scaling algorithms of quadplay's `tools/scalepix.html`
(the checkout at `quadplay.git/tools/scalepix.html`, <https://github.com/factory797/quadplay>), of Eagle and
the 2xSaI family (from DOSBox's source), and `depixel.c` a port of Depixelizing Pixel Art, so that
the page can enlarge the 320x200 picture 2x (3x for hq3x, 4x for hq4x and one of the depixelizer's choices) every frame. The page then draws the result with its "Sharp
scaling" step (nearest pixels up to a whole multiple, then smoothed down by the browser).

`tools/scaler-test.mjs` runs the original of each algorithm (the JavaScript of `scalepix.html`, DOSBox's
`render_templates_sai.h` through `tools/sai-ref.c`, a definition of Eagle, depixel-js, and js-hqx for hq3x and hq4x) and these ports on the
same pictures and compares every output pixel.

| Algorithm | Design | Implementation ported | License |
|---|---|---|---|
| EPX / Scale2x | Eric Johnston, Andrea Mazzoleni | scalepix `runEPX`, Copyright 2020 Morgan McGuire | MIT |
| MMPX | Morgan McGuire, Mara Gagiu, "Pixel Art Scaling: MMPX", JCGT 2021 (<https://casual-effects.com/research/McGuire2021PixelArt/>) | scalepix `runMMPX2X`, Copyright 2020 Morgan McGuire | MIT |
| Bilinear, unbiased bilinear | well known | scalepix `runBilinear2X`, `runUnbiasedBilinear2X`, Copyright 2020 Morgan McGuire | MIT |
| xBR 2x | Hyllian | xBRjs <https://github.com/joseprio/xBRjs>, Copyright 2020 Josep del Rio (the copy in scalepix) | MIT |
| hq2x | Maxim Stepin | javascript-hqx <https://github.com/Eliastik/javascript-hqx> (the minified copy in scalepix), Copyright 2003 Maxim Stepin, 2010 Cameron Zemek, 2011 Tamme Schichler, 2012 A. Eduardo Garcia, 2013 Kevin Kwok | LGPL 3 or later |
| hq3x, hq4x | Maxim Stepin | js-hqx <https://github.com/phoboslab/js-hqx> (`hqx.js`, a direct JavaScript port of the C code of hqx), Copyright (C) 2003 Maxim Stepin, 2010 Cameron Zemek, 2010 Dominic Szablewski; the 256 cases of each (`hq3x_cases.inc`, `hq4x_cases.inc`) are written from it by `tools/gen-hqx.mjs`, and `run_hq3x`, `run_hq4x` and the four mixes only they use are in `scalers.c` | LGPL 2.1 or later |
| Scale3x (AdvMAME3x) | Andrea Mazzoleni, the Scale2x project (<http://scale2x.sourceforge.net/>), 2001 to 2004 | written from its rules in the form of the shader `scalenx/shaders/scale3x.cg` of libretro's common-shaders (<https://github.com/libretro/common-shaders>: "Copyright (C) 2001, 2002, 2003, 2004 Andrea Mazzoleni, License: GNU-GPL"), in `scalers.c` and `scaler-shaders.js`; `scaler-test.mjs` compares it with the rules as the Scale2x project publishes them | GPL 2 or later (like the rest of this port) |
| Eagle | Dirk Stevens (the Eagle library, 1998 to 1999; the rule is a published, simple one: a corner takes the colour of the three pixels around it when they agree, <https://web.archive.org/web/20001031170950/http://www.retrofx.com:80/rfxeagleprinciple.html>) | written from that definition in `scalers.c` (`run_eagle`) | the repository's |
| 2xSaI, Super 2xSaI, Super Eagle | Derek Liauw Kie Fa ("Kreed"), 1999 to 2001 | `src/gui/render_templates_sai.h` of DOSBox (the checkout at `dosbox-wasm.git/vendor/dosbox`), Copyright 2002-2010 The DOSBox Team; `run_sai` in `scalers.c` is a translation of it | GPL 2 or later (the DOSBox header says so) |
| cleanEdge | torcado, "cleanEdge, a pixel art upscaling algorithm for clean rotations" (<https://torcado.com/cleanEdge/>) | the shader of the gist <https://gist.github.com/torcado194/e2794f5a4b22049ac0a41f972d14c329> (`cleanEdge.gdshader` / `cleanEdge-shadertoy.glsl`), Copyright (c) 2022 torcado; `run_cleanedge` in `scalers.c` and the cleanEdge shader of `web/scaler-shaders.js` are translations of it; `tools/cleanedge-original.glsl` is the unchanged Shadertoy version, kept for the check of the ports | MIT |
| xBRZ | Zenju (xBRZ) | the "xbrz-freescale" shader of libretro's common-shaders (<https://github.com/libretro/common-shaders>, `xbrz/shaders/xbrz-freescale.cg`: "4xBRZ shader - Copyright (C) 2014-2016 DeSmuME team", with Hyllian's xBR vertex code and texel mapping, Copyright (C) 2011/2016 Hyllian); the shader in `web/scaler-shaders.js` is a translation of it for a result of any whole number of times the picture (the positions of the result pixels and the scale of the blend come from the factor; 2x is the original's 4xBRZ shader's rules at the scale 2; the alpha channel goes into its distances and tests, which makes no difference for an opaque picture); it exists only as a shader (WebGL, WebGL 2, WebGPU) | GPL 2 or later (the DeSmuME header), MIT for Hyllian's part |
| OmniScale | Lior Halphon, for SameBoy (<https://github.com/LIJI32/SameBoy>), from June 2016 | `Shaders/OmniScale.fsh` of SameBoy, "Copyright (c) 2015-2026 Lior Halphon", the Expat licence (which is the MIT licence); the shader in `web/scaler-shaders.js` is a translation of it for a result of any whole number of times the picture (the place of the result pixel in its picture pixel is `(sx + 0.5) / K`; the quarter at the very middle of a pixel, for an odd factor, is always the first, where the original goes by the rounding of the card), with the linear light of SameBoy's own wrapper `MasterShader.fsh` (colours to the power of 2.2 on the way in and of 1 / 2.2 on the way out) and with alpha added (premultiplied, two fully transparent pixels are the same, a difference of alpha is a difference), which makes no difference for an opaque picture; `tools/sameboy/OmniScale.fsh` is the unchanged shader behind SameBoy's licence, kept for the check of the port (`tools/scaler-gpu-check.js`); it exists only as a shader (WebGL, WebGL 2, WebGPU) | MIT |
| SameBoy's other scalers: Bilinear ("Bilinear, linear light"), SmoothBilinear, Pixelated ("Sharp bilinear"), AAScale2x, AAScale4x, OmniScaleLegacy, AAOmniScaleLegacy | Lior Halphon, for SameBoy (<https://github.com/LIJI32/SameBoy>); its HQ2x (`HQ2x.fsh`) is not ported: it is written after Clément Bœsch's "Butchering hqx scaling filters" (<https://blog.pkh.me/p/19-butchering-hqx-scaling-filters.html>, 21 June 2014, which SameBoy's file names as its source), and for the pattern 0x2F it mixes 4:1:1 (1.04:1:1 until June 2020) where the article and hqx mix 14:1:1, which looks like a slip; with that weight put back it gives the pixels of `hq2x` here, so it would add nothing (the unchanged file is kept in `tools/sameboy/`, and the scaler page tells the story); the Scale2x of its AAScale2x and AAScale4x is, in SameBoy's file, "adapted from" the gist <https://gist.github.com/singron/3161079> ("Scale2x (aka AdvMame2x): algorithm found at scale2x.sourceforge.net"; the gist has no licence text) | `Shaders/Bilinear.fsh`, `SmoothBilinear.fsh`, `Pixelated.fsh`, `AAScale2x.fsh`, `AAScale4x.fsh`, `OmniScaleLegacy.fsh` and `AAOmniScaleLegacy.fsh` of SameBoy, "Copyright (c) 2015-2026 Lior Halphon", the Expat licence; the shaders in `web/scaler-shaders.js` (`sbbilinear`, `sbsmooth`, `sbsharp`, `sbaa2x`, `sbaa4x`, `sblegacy`, `sbaalegacy`) are translations of them for a result of any whole number of times the picture (the place of the result pixel in its picture pixel is `(sx + 0.5) / K`), with the linear light of SameBoy's wrapper `MasterShader.fsh` and with alpha added (premultiplied; a difference of alpha is a difference of colour, and the distance of OmniScaleLegacy has the alpha in it, which changes nothing for an opaque picture); where a result pixel lies exactly on the line a shader decides by (an even factor for the Legacy ones, a factor that does not divide by 4 for AAScale4x, an odd one for the others), SameBoy's own result goes by the rounding of the card, and this one always takes the first side (left, upper), the same on every card. SameBoy's NearestNeighbor is the page's Pixelated filter, and its Scale2x and Scale4x give the same pixels as EPX (2x and 4x). The unchanged sources of all of them are in `tools/sameboy/` (with SameBoy's licence), for `__sameboyCheck` of `tools/scaler-gpu-check.js` | MIT |
| Effects: CRT, Flat CRT, LCD, Monochrome LCD (not scalers: looks) | Lior Halphon, for SameBoy (<https://github.com/LIJI32/SameBoy>) | `Shaders/CRT.fsh`, `FlatCRT.fsh`, `LCD.fsh` and `MonoLCD.fsh` of SameBoy, "Copyright (c) 2015-2026 Lior Halphon", the Expat licence; the shaders in `web/effect-shaders.js` are translations of them into the dialect of the shaders (`const float` for the `#define`s, a float test of the odd column for `bool(int(x) & 1)`, `1.0 / y_curve` for `1 / y_curve`; the same arithmetic otherwise), with the linear light of SameBoy's wrapper `MasterShader.fsh`; the `position` is that of the pixel of the screen, and the picture it looks at is the frame the renderer has drawn into a texture (the scaler's result, which for a browser filter as the scaler is the plain 320x200 picture: the cells of the effect). They exist only as shaders (WebGL, WebGL 2, WebGPU); the unchanged sources are in `tools/sameboy/`, for `__effectCheck` of `tools/scaler-gpu-check.js` | MIT |
| Super-xBR | Hyllian (sergiogdb@gmail.com), "Super-xBR", 2015 | the passes `super-xbr-pass0.cg`, `-pass1.cg` and `-pass2.cg` of libretro's common-shaders (<https://github.com/libretro/common-shaders>, `xbr/shaders/super-xbr`), "Copyright (c) 2015 Hyllian", with the default parameters of the presets `super-xbr-2p` and `super-xbr-3p-smoother` (their last pass, `custom-jinc2-sharper`, is not used: the sharp step of the page resamples); `web/scaler-passes.js` is a line by line translation of them into the dialect of the shaders (premultiplied alpha added); it exists only as a shader (WebGL, WebGL 2, WebGPU) | MIT |
| ScaleFX | Sp00kyFox (ScaleFX@web.de), "ScaleFX", 2016 | the passes `scalefx-pass0.cg` to `scalefx-pass4.cg` and the preset `scalefx.cgp` of libretro's common-shaders (<https://github.com/libretro/common-shaders>, `scalefx/shaders`), "Copyright (c) 2016 Sp00kyFox - ScaleFX@web.de" (MIT), with the default parameters of their `#pragma parameter` lines; `web/scaler-passes.js` is a line by line translation of them into the dialect of the shaders (boolean vectors as floats of 0 or 1; the metric of the first pass looks at alpha too, which changes nothing for an opaque picture); it exists only as a shader (WebGL, WebGL 2, WebGPU; it needs float render targets) | MIT |
| ScaleFX-Hybrid | Sp00kyFox (ScaleFX@web.de), "ScaleFX", 2016, with the reverse antialiasing of the `scalefx+rAA` family | the pass `scalefx-pass4-hybrid.cg` and the preset `scalefx-hybrid.cgp` of libretro's common-shaders (<https://github.com/libretro/common-shaders>, `scalefx/`), with passes 0 to 3 of ScaleFX; in `web/scaler-passes.js`, checked against the original pass by `tools/scalefx-hybrid-check.js` | MIT |
| Depixelizing Pixel Art | Johannes Kopf and Dani Lischinski, "Depixelizing Pixel Art", SIGGRAPH 2011 (<https://johanneskopf.de/publications/pixelart/>) | `depixel.c` follows function by function Jimb Esser's JavaScript port depixel-js (<https://github.com/Jimbly/depixel-js>, MIT per its README and `package.json`), which is in turn a port of Felix Kreuzer's GPU version "Depixelizing Pixel Art on GPUs", 2014 (<https://github.com/falichs/Depixelizing-Pixel-Art-on-GPUs>, MIT per depixel-js's README) | MIT |

The pieces under the MIT license (the scalepix ones, xBR, Super-xBR, ScaleFX and ScaleFX-Hybrid, cleanEdge, OmniScale, the other scalers of SameBoy and its screen effects, and the depixelizer; the depixelizer is a port of code that carries the line
"Copyright (c) 2015 Felix Kreuzer ... This source is subject to the MIT License" in its source headers, and depixel-js, which
Jimb Esser says in its README and `package.json` is MIT as well, has no copyright line of its own):

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
> associated documentation files (the "Software"), to deal in the Software without restriction, including
> without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
> following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial
> portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
> LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO
> EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
> IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
> USE OR OTHER DEALINGS IN THE SOFTWARE.

The hq2x part (`hq2x_cases.inc`, which `tools/gen-hq2x.mjs` writes from the JavaScript, and the
`Mix*`, `get_yuv` and `diff` helpers and `run_hq2x` in `scalers.c`) is a translation of LGPL code
and stays under the GNU Lesser General Public License, version 3 or (at your option) any later version.
The hq3x and hq4x part (`hq3x_cases.inc` and `hq4x_cases.inc`, which `tools/gen-hqx.mjs` writes from js-hqx, `run_hq3x` and `run_hq4x`,
and the mixes `Mix7To1`, `Mix2To7To7`, `Mix1To1` and `Mix5To3`) is a translation of LGPL code too, js-hqx, which says "either version 2.1 of the
License, or (at your option) any later version", and is conveyed with the rest of the hqx code under version 3 or later of the LGPL
(`COPYING.LGPLv3`, which says it adds permissions to the GNU General Public License version 3,
<https://www.gnu.org/licenses/gpl-3.0.html>). The hqx sources say:

> hqx-java is free software: you can redistribute it and/or modify it under the terms of the GNU Lesser General
> Public License as published by the Free Software Foundation, either version 3 of the License, or (at your
> option) any later version. hqx-java is distributed in the hope that it will be useful, but WITHOUT ANY
> WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.

The 2xSaI, Super 2xSaI and Super Eagle part (`run_sai` and its helpers in `scalers.c`) is a translation of GPL code
(the DOSBox Team's, "either version 2 of the License, or (at your option) any later version") and stays under the GNU General
Public License, version 2 or (at your option) any later version, which is what the repository is under.  `tools/sai-ref.c`,
which only the test builds, includes DOSBox's header at test time and does not copy it.

The repository is "GPL version 2 or newer" (`LICENSE`), so the combination can be conveyed
under version 3 of the GPL; a build for a place that needs GPL 2 only has to leave `hq2x`, `hq3x` and `hq4x` out.

The shader versions of the scalers (`web/scaler-shaders.js`, run by the WebGL, WebGL 2 and WebGPU renderers) are translations of the C
versions in this folder and have the licences of the C versions they come from (xBRZ, Super-xBR, ScaleFX, OmniScale, SameBoy's other scalers and its effects have no C version: their rows above are their licences): EPX, MMPX, bilinear, xBR and cleanEdge MIT (the same notices apply),
HQ2x LGPL 3 or later (`web/hq2x-table.js` is generated from `hq2x_cases.inc` by `tools/gen-hq2x-table.mjs`; the mixing and the
colour test in the shader follow the JavaScript port of hqx), HQ3x and HQ4x LGPL 2.1 or later (`web/hqx-table.js` is generated from js-hqx by
`tools/gen-hqx.mjs`, with the same mixing and colour test), the 2xSaI family GPL 2 or later, Eagle as above.

The rendering stage of the GPU renderers (`web/depixel-shaders.js`) is a translation of `gauss_rasterize` and `build_cell_segments` of
`depixel.c` into GLSL and WGSL and has its licence (MIT; depixel-js by Jimb Esser after Felix Kreuzer's GPU version).  Kreuzer's checkout
(<https://github.com/falichs/Depixelizing-Pixel-Art-on-GPUs>, `shaders/GaussRasterizer/GaussRasterizer.frag`, `src/CellGraphBuilder.cpp`: "Copyright (c) 2015
Felix Kreuzer ... subject to the MIT License") was the reference for how the stages and the data between them are laid out; no code is copied from it.

What differs from depixel-js, on purpose: nothing in the output (46 pictures at 2x, and 9 each at 1x, 3x and 4x, are identical pixel for pixel).
The code is C, with static arrays instead of
allocated ones, the splines of a block of cells are collected once per block instead of once per pixel, and the pixels
that a window position reaches are listed once per row of cells; the JavaScript's border padding, similarity mask and debug output are left out.

The text `COPYING.LGPLv3` is the copy that `SurrealEngine.git/SurrealVideo/COPYING.LGPLv3` carries (7651 bytes,
"Version 3, 29 June 2007").

What differs from the JavaScript, on purpose: reads outside the picture come from a padded copy (clamping to
the edge, which is what the JavaScript does), and the code is C with 32-bit unsigned pixels. Where the JavaScript
leans on its number types (the signed shifts of the alpha byte in the hq2x mixers, `Math.round`, truncating
doubles with `<<`), the ports do the same, so that the output is identical.

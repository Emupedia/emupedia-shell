/* Reference for tools/adv-check.mjs: runs AdvanceMAME's own Scale2k, Scale3k and Scale4k (advance/blit/scale2k.c, scale3k.c, scale4k.c and interp.h of
 * https://github.com/amadvance/advancemame, Andrea Mazzoleni, GPL 2 or later: the `_32_def` functions, the plain C versions that the SSE4.1 and NEON ones copy)
 * on a picture of 32-bit pixels, so that EmuShell's shaders (web/scaler-adv.js) can be compared with the code they come from.  The functions work on three rows of
 * the source (the one above, the row itself, the one below) and handle the left and right edge themselves; the rows above the first and below the last are the
 * first and the last row here, the edge as every scaler of EmuShell sees it.  Only the externals interp.h declares are defined here.  Not part of any build of the
 * game or the page. */
#include <stdint.h>
#include <emscripten.h>
#include "scale2k.h"
#include "scale3k.h"
#include "scale4k.h"

unsigned interp_red_mask, interp_green_mask, interp_blue_mask;
int interp_red_shift, interp_green_shift, interp_blue_shift;

/* n = 2, 3 or 4; `src` is w x h pixels, `dst` n*w x n*h */
EMSCRIPTEN_KEEPALIVE void ref_scalek(int n, const uint32_t *src, int w, int h, uint32_t *dst)
{
    int y;

    for (y = 0; y < h; y++) {
        const uint32_t *s0 = src + (y > 0 ? y - 1 : 0) * w;
        const uint32_t *s1 = src + y * w;
        const uint32_t *s2 = src + (y < h - 1 ? y + 1 : h - 1) * w;
        uint32_t *d0 = dst + (size_t)(y * n) * (n * w);
        uint32_t *d1 = d0 + n * w;
        uint32_t *d2 = d1 + n * w;
        uint32_t *d3 = d2 + n * w;

        if (n == 2)
            scale2k_32_def(d0, d1, s0, s1, s2, w);
        else if (n == 3)
            scale3k_32_def(d0, d1, d2, s0, s1, s2, w);
        else
            scale4k_32_def(d0, d1, d2, d3, s0, s1, s2, w);
    }
}

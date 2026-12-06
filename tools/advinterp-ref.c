/* Reference for tools/adv-check.mjs: runs DOSBox's own AdvInterp2x and AdvInterp3x on a picture of 32-bit pixels.  The two macros that make a pixel of each
 * (ADVINTERP2X_FUNC and ADVINTERP3X_FUNC) are cut out of DOSBox's src/gui/render_templates.h (GPL 2 or later) unchanged by tools/adv-ref.mjs into advinterp-gen.h, together
 * with interp_w2 of src/gui/render_scalers.cpp; only the few macros they rely on are defined here, as DOSBox defines them for 32-bit pixels (render_templates.h).  Not part
 * of any build of the game or the page. */
#include <stdint.h>
#include <emscripten.h>

typedef uint32_t PTYPE;
typedef uint32_t Bit32u;
#define redMask   0xff0000
#define greenMask 0x00ff00
#define blueMask  0x0000ff
#define redblueMask (redMask | blueMask)

static int SCALER_COMPLEXWIDTH;                  /* the pitch of the picture, as the macros below use it */
#define C0 fc[-1 - SCALER_COMPLEXWIDTH]
#define C1 fc[+0 - SCALER_COMPLEXWIDTH]
#define C2 fc[+1 - SCALER_COMPLEXWIDTH]
#define C3 fc[-1]
#define C4 fc[+0]
#define C5 fc[+1]
#define C6 fc[-1 + SCALER_COMPLEXWIDTH]
#define C7 fc[+0 + SCALER_COMPLEXWIDTH]
#define C8 fc[+1 + SCALER_COMPLEXWIDTH]

#include ADVINTERP_GEN

/* n = 2 or 3.  `pad` has a border of 1 pixel around the w x h picture, `stride` pixels a row; `dst` is n*w x n*h */
EMSCRIPTEN_KEEPALIVE void ref_advinterp(int n, const uint32_t *pad, int stride, int w, int h, uint32_t *dst)
{
    int x, y;

    SCALER_COMPLEXWIDTH = stride;
    for (y = 0; y < h; y++)
        for (x = 0; x < w; x++) {
            const PTYPE *fc = pad + (y + 1) * stride + x + 1;
            PTYPE line0[3], line1[3], line2[3];
            int i;

            if (n == 2) {
                ADVINTERP2X_FUNC
            } else {
                ADVINTERP3X_FUNC
            }
            for (i = 0; i < n; i++) {
                dst[(n * y) * n * w + n * x + i] = line0[i];
                dst[(n * y + 1) * n * w + n * x + i] = line1[i];
                if (n == 3)
                    dst[(n * y + 2) * n * w + n * x + i] = line2[i];
            }
        }
}

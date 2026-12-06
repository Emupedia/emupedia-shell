/* A harness around AdvanceMAME's own lq2x.c, lq3x.c and lq4x.c (advance/blit/ of tag v3.0 of github.com/amadvance/advancemame; Copyright (C) 2003, 2004, 2008 Andrea Mazzoleni,
 * GNU General Public License, version 2 or later; built by tools/lq-check.mjs with the include folder of tools/lq-ref and that of the files): the 32-bit versions, row by row
 * the way the program calls them (a row above, the row, a row below: the first and last row twice), for a whole picture of w x h pixels into one of n w x n h. */
#include "interp.h"
#include "lq2x.h"
#include "lq3x.h"
#include "lq4x.h"

/* the 16-bit code of interp.h reads these; nothing here calls it */
unsigned interp_mask[2];
unsigned interp_red_mask, interp_green_mask, interp_blue_mask;
int interp_red_shift, interp_green_shift, interp_blue_shift;
unsigned interp_near_mask;
unsigned interp_highnot_mask;

void ref_lq(int n, const unsigned* src, int w, int h, unsigned* dst)
{
	int y;
	for (y = 0; y < h; ++y) {
		const unsigned* s0 = src + (y > 0 ? y - 1 : 0) * w;
		const unsigned* s1 = src + y * w;
		const unsigned* s2 = src + (y < h - 1 ? y + 1 : h - 1) * w;
		unsigned* d0 = dst + (y * n) * (w * n);
		unsigned* d1 = d0 + w * n;
		unsigned* d2 = d1 + w * n;
		unsigned* d3 = d2 + w * n;
		if (n == 2) lq2x_32_def(d0, d1, s0, s1, s2, w);
		else if (n == 3) lq3x_32_def(d0, d1, d2, s0, s1, s2, w);
		else lq4x_32_def(d0, d1, d2, d3, s0, s1, s2, w);
	}
}

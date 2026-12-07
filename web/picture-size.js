// The size a game that draws its own canvas is asked to draw at (canvas-video.js, the Picture size setting).  The game draws a whole number of times fewer pixels than the
// window has, in each direction, and the page stretches the picture to the window: a cell of a screen effect is then exactly that many screen pixels at any window size.

/** What the Picture size setting can be: Full, Half, Third, Quarter of the window (the number a pixel of the game's picture is across, in screen pixels). */
export const PICTURE_DIVISORS = [1, 2, 3, 4];

/** The divisor a saved or given value means: a number, or a string of one, that is one of PICTURE_DIVISORS; anything else is Full (1). */
export function divisorOf(value) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return PICTURE_DIVISORS.includes(number) ? number : 1;
}

/** The size, in pixels, to ask the game to draw at: the frame's box in CSS pixels (width, height) times the device pixel ratio, divided by the divisor, rounded, at least
 * one pixel each way. */
export function pictureSize({ width, height, dpr = 1, divisor = 1 }) {
  const size = (cssPixels) => Math.max(1, Math.round((cssPixels * dpr) / divisor));
  return { width: size(width), height: size(height) };
}

// The picture settings of a game that draws its own canvas: Picture size (how large the game draws, picture-size.js), Screen effect (the 19 effects of effect-shaders.js, drawn by
// display.js over the game's canvas) and Brightness.  The settings panel builds a row for each control of the settings model it finds, so this makes the controls for the
// model (canvasVideoModel) and the texts of the effects (EFFECT_CHOICES); the rows come from the bar's own Video section.
//
// This file does not import effect-shaders.js or display.js: a game that never chooses an effect loads none of the shader code.

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// what every effect that draws cells says last: a game's picture at the size of the window has the pixels of the screen, so a cell of it is one of them
const CELLS = 'At Full size a cell of the picture is one screen pixel and this shows little; a smaller Picture size shows it.';

const GROUPS = [
  { label: 'CRT', cells: true, help: 'Screens with a tube: SameBoy\'s CRT and Flat CRT, zfast CRT, a dot mask, the smeared phosphor, and the TV with its rows of lines.' },
  { label: 'LCD and handhelds', cells: true, help: 'Small screens: SameBoy\'s LCD and Monochrome LCD, and the tiles of the handheld shaders of Hyllian (Bevel, Retro) and Themaister (Bead).' },
  { label: 'Colour', cells: false, help: 'The colours of the picture changed: grey, the four greens of the Game Boy, and the four colours of the Super Game Boy.' },
  { label: 'Image', cells: false, help: 'Filters that paint over the picture: the glow of Neon, the lit edges of Emboss, and Kuwahara\'s flat painted areas.' },
];

// value (the name in effect-shaders.js), label, group (an index of GROUPS), what it does
const EFFECTS = [
  ['crt', 'CRT', 0, 'CRT: a curved tube with rounded corners, a shadow mask with the red, green and blue sub-pixels of every pixel, scanlines and a soft vertical blur.'],
  ['flatcrt', 'Flat CRT', 0, 'Flat CRT: the CRT on a flat screen, with no curve and no rounded corners.'],
  ['zfast', 'zfast CRT', 0, 'zfast CRT of Greg Hogan: the picture enlarged with a sharpened bilinear, scanlines that are darker for dark pixels and thinner for bright ones, and a mask on every other screen column.'],
  ['dotmask', 'Dot mask', 0, 'Dot mask of cgwg and Timothy Lottes: every pixel of the screen is red, green or blue (1.5 of it, the others 0.5) in the pattern of a VGA shadow mask.'],
  ['phosphor', 'Phosphor', 0, 'Phosphor of Themaister: every pixel of the picture is three stripes of phosphor, each lit by the pixel and the two before it, which smears the picture a little to the right; brighter at the top of a row.'],
  ['tv', 'TV', 0, 'TV: the four rows of screen pixels in every pixel of the picture are the colour times 1, 5/8, 5/16 and 5/32, like the lines of an interlaced TV.'],
  ['tvzero', 'TV (interlaced)', 0, 'TV, interlaced: of every four rows of the picture, the first is as it is and the next three are the colour times 5/8, 5/16 and 5/32.'],
  ['lcd', 'LCD', 1, 'LCD: the red, green and blue sub-pixels of an LCD and the dark gaps between its rows.'],
  ['monolcd', 'Monochrome LCD', 1, 'Monochrome LCD: smooth between pixels, with a dark border to every cell and a faint shadow, like the screen of an old handheld.'],
  ['bevel', 'Bevel', 1, 'Bevel of Hyllian: every pixel of the picture is a tile, lighter at its top left corner and darker at the bottom right, more for dark colours.'],
  ['retro', 'Retro', 1, 'Retro of Hyllian: every pixel of the picture is a bright tile with a dark gap to the right and below, brighter towards its bottom right corner.'],
  ['bead', 'Bead', 1, 'Bead of Themaister: every pixel of the picture is a round bead, full between a fifth and a third of the way out from its middle and fading out on both sides.'],
  ['rgbprinter', 'Dot matrix', 1, 'Dot matrix: every pixel of the picture is four dots, the top left with the whole colour, the top right with only its green, the bottom left only its blue and the bottom right only its red.'],
  ['grayscale', 'Grey', 2, 'Grey: the brightness of every pixel alone.'],
  ['gbgreen', 'Game Boy green', 2, 'Game Boy: four bands of brightness as the four greens of the first Game Boy (#0f380f, #306230, #8bac0f, #9bbc0f).'],
  ['sgbgreen', 'Super Game Boy', 2, 'Super Game Boy: four bands of brightness as the four colours of the Link\'s Awakening palette on the Super Game Boy (#5a3921, #6b8c42, #7bc67b, #ffffb5).'],
  ['neon', 'Neon', 3, 'Neon of Themaister: the edges of the picture glow in the colours on both sides of them, on black.'],
  ['emboss', 'Emboss', 3, 'Emboss: middle grey, with the difference of the picture a screen pixel down and right and a screen pixel up and left on top: only the lines where two pixels of the picture meet show.'],
  ['kuwahara', 'Kuwahara', 3, 'Kuwahara: the brightness of a pixel is the mean of the least varying 2x2 square around it, and the colour is its own: flat, painted areas that keep their edges.'],
];

/** The 19 screen effects, in the order of the list: { value (the name in effect-shaders.js), label, group, help, cells (it draws cells, so it needs a picture smaller than the window) }. */
export const EFFECT_CHOICES = EFFECTS.map(([value, label, group, what]) => ({
  value, label, group: GROUPS[group].label, cells: GROUPS[group].cells, help: GROUPS[group].cells ? `${what} ${CELLS}` : what,
}));

/** What a saved or given effect means: the name of one of the 19, or `off` for Off and for anything else. */
export function effectOf(value) {
  return value === 'off' || EFFECT_CHOICES.some((c) => c.value === value) ? value : 'off';
}

const SIZES = [
  ['1', 'Full', 'The game draws at the size of your window or screen: the sharpest picture, and how the game always looks.'],
  ['2', 'Half', 'The game draws half as wide and half as high as the window and the page stretches it with sharp pixels: a chunkier picture, and easier on a slow card. A cell of a screen effect is 2 screen pixels.'],
  ['3', 'Third', 'The game draws a third as wide and a third as high as the window, stretched with sharp pixels: a chunky, retro picture. A cell of a screen effect is 3 screen pixels.'],
  ['4', 'Quarter', 'The game draws a quarter as wide and a quarter as high as the window, stretched with sharp pixels: the chunkiest picture. A cell of a screen effect is 4 screen pixels.'],
];

const SIZE_TITLE = 'How large the game draws its picture. A smaller picture is stretched to the window with sharp pixels: a chunkier, retro look, and the cells that the screen effects need. Full is the size of the window.';
const EFFECT_TITLE = 'Screen effects, which draw the picture one pixel of it at a time: CRT and LCD looks, handheld tiles, the colours of the Game Boy and a few paintings of the picture. At Full size the game\'s picture has the pixels of your screen, so the effects that draw cells show little: choose a smaller Picture size for them. The Brightness setting still applies.';
const BRIGHTNESS_TITLE = 'How bright the picture is, from 50% to 200%. 100% leaves it as the game draws it.';

/** The controls of the settings model, as HTML for options.stage.model: Picture size (only for a game that can take a size: `picture`), Screen effect and Brightness. */
export function canvasVideoModel({ picture = false } = {}) {
  const size = picture ? `<label class="pick" title="${escape(SIZE_TITLE)}">
  <span>Picture size</span>
  <select id="picturesize" aria-label="Picture size">
${SIZES.map(([value, label, help]) => `    <option value="${value}" data-help="${escape(help)}">${label}</option>`).join('\n')}
  </select>
</label>
` : '';
  const groups = GROUPS.map((group) => `    <optgroup label="${escape(group.label)}" data-family data-help="${escape(group.help)}">
${EFFECT_CHOICES.filter((c) => c.group === group.label).map((c) => `      <option value="${c.value}" data-help="${escape(c.help)}">${escape(c.label)}</option>`).join('\n')}
    </optgroup>`).join('\n');
  return `${size}<label class="pick" title="${escape(EFFECT_TITLE)}">
  <span>Effects</span>
  <select id="effect" aria-label="Screen effect">
    <option value="off" data-help="No effect.">Off</option>
${groups}
  </select>
</label>
<input id="brightness" type="range" min="50" max="200" step="5" value="100" data-default="100" aria-label="Brightness" title="${escape(BRIGHTNESS_TITLE)}">
`;
}

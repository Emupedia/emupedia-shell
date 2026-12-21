// Checks the drawings of the rows' icons in web/bar.js (ICON) with data, no browser: each is a few shapes of the kinds that the shell draws, with numbers that lie on the 24 grid, and the two that were traced
// from a picture (emupedia, halo) have the pieces that they should.   node tools/icons-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'bar.js'), 'utf8');
const table = /const ICON = \{([\s\S]*?)\n\};/.exec(source)?.[1] ?? '';
const icons = Object.fromEntries([...table.matchAll(/^ {2}(\w+): '((?:[^'\\]|\\.)*)',/gm)].map(([, name, body]) => [name, body]));
const count = (name, tag) => (icons[name].match(new RegExp(`<${tag}\\b`, 'g')) || []).length;

const tests = {
  'the table has the icons that the rows name, and the two traced ones'() {
    assert.ok(Object.keys(icons).length > 60, `${Object.keys(icons).length} icons found in ICON`);
    for (const name of ['emupedia', 'halo', 'lambda', 'info', 'save']) assert.ok(icons[name], `${name} is in the table`);
  },
  'every icon is made of the shapes that the shell draws, with its groups closed, and the traced ones have their numbers on the grid'() {
    for (const [name, body] of Object.entries(icons)) {
      const tags = [...body.matchAll(/<\/?([a-z]+)/g)].map((found) => found[1]);
      assert.ok(tags.every((tag) => ['path', 'circle', 'rect', 'g'].includes(tag)), `${name} has a shape that the shell does not draw: ${[...new Set(tags)].join(' ')}`);
      assert.equal((body.match(/<g\b/g) || []).length, (body.match(/<\/g>/g) || []).length, `${name}: its groups are closed`);
      // (the numbers of a path that is written with relative commands go below 0; the two traced ones are absolute, and are all on the grid)
      if (name !== 'emupedia' && name !== 'halo') continue;
      for (const found of body.matchAll(/\b(?:d|cx|cy|r|x|y|width|height)="([^"]*)"/g)) {
        for (const number of found[1].match(/-?\d*\.?\d+/g) || []) assert.ok(Number(number) >= -1 && Number(number) <= 25, `${name}: ${number} is off the grid`);
      }
    }
  },
  'the logo of Emupedia is six plates, three orbs and three points, every one of them an outline: nothing is filled'() {
    assert.equal(count('emupedia', 'circle'), 3, 'the three orbs');
    assert.equal(count('emupedia', 'path'), 9, 'six plates and three points');
    assert.ok(!/fill=/.test(icons.emupedia), 'no fill: a line drawing, like the others');
  },
  'the helmet of Halo is a line drawing of its shell, its visor, its brow and its vents'() {
    assert.equal(count('halo', 'path'), 4);
    assert.ok(!/fill="currentColor"/.test(icons.halo), 'no fill');
  },
  'the outlines that were traced are closed, and no point of one is twice in a row'() {
    for (const name of ['emupedia', 'halo']) {
      for (const found of icons[name].matchAll(/<path d="([^"]*)"/g)) {
        for (const part of found[1].split(/(?=M)/)) {
          // (the helmet's brow and vents are lines, which are open; the outlines of the plates are polygons)
          if (name === 'emupedia') assert.ok(/z$/i.test(part), `${name}: an outline that is not closed: ${part.slice(0, 40)}`);
          const points = part.match(/-?\d*\.?\d+ -?\d*\.?\d+/g) || [];
          for (let i = 1; i < points.length; i++) assert.notEqual(points[i], points[i - 1], `${name}: the same point twice in a row (${points[i]})`);
        }
      }
    }
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

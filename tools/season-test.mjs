// The logo of About Emupedia: the Christmas one from December 20 (December 19 in a leap year, the 354th day of the year in both) to December 31, the standard one from January 1
// (web/season.js, aboutEmupedia in web/dom.js).   node tools/season-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aboutEmupedia, stageHtml } from '../web/dom.js';
import { christmasLogoSeason, isLeapYear } from '../web/season.js';

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
let failed = false;
const check = (name, ok, detail = '') => { if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'FAIL '} ${name}${detail ? `  (${detail})` : ''}`); };
const at = (year, month, day, hour = 12, minute = 0) => new Date(year, month - 1, day, hour, minute);

check('leap years: 2024, 2028 and 2000 are, 1900, 2026 and 2100 are not', [2024, 2028, 2000].every(isLeapYear) && ![1900, 2026, 2100, 2027].some(isLeapYear));

// the edges, at the first and the last minute of a day
const edges = [
  [at(2026, 12, 19, 23, 59), false, 'December 19 of a common year, the last minute'], [at(2026, 12, 20, 0, 0), true, 'December 20 of a common year, the first minute'],
  [at(2026, 12, 31, 23, 59), true, 'December 31, the last minute'], [at(2027, 1, 1, 0, 0), false, 'January 1, the first minute'],
  [at(2028, 12, 18, 23, 59), false, 'December 18 of a leap year, the last minute'], [at(2028, 12, 19, 0, 0), true, 'December 19 of a leap year, the first minute'],
  [at(2028, 12, 31, 23, 59), true, 'December 31 of a leap year'], [at(2029, 1, 1, 0, 0), false, 'January 1 after a leap year'],
  [at(2100, 12, 19), false, 'December 19, 2100 (not a leap year)'], [at(2100, 12, 20), true, 'December 20, 2100'],
  [at(2000, 12, 19), true, 'December 19, 2000 (a leap year, as every fourth hundred)'], [at(1900, 12, 19), false, 'December 19, 1900 (not a leap year)'],
  [at(2026, 6, 20), false, 'June 20: only December counts'], [at(2026, 11, 30), false, 'November 30'],
];
for (const [date, expected, what] of edges) check(`${what}: ${expected ? 'Christmas' : 'standard'} logo`, christmasLogoSeason(date) === expected);

// every day of 103 years: the Christmas logo is for the 354th day of the year and each after it, and for no other
let wrong = '';
for (let year = 1999; year <= 2101 && !wrong; year++) {
  const days = isLeapYear(year) ? 366 : 365;
  for (let n = 1; n <= days; n++) {
    const date = new Date(year, 0, n, 12);
    if (christmasLogoSeason(date) !== (n >= 354)) { wrong = `${date.toDateString()} (day ${n})`; break; }
  }
}
check('over every day of 1999 to 2101 the Christmas logo shows exactly from the 354th day of the year', !wrong, wrong);

// About Emupedia
const logoOf = (date) => /<img class="about-logo" src="([^"]+)"/.exec(aboutEmupedia(date))?.[1] ?? '';
check('About Emupedia shows the Christmas logo on December 20, 2026', /\/emupedia-logo-xmas\.svg$/.test(logoOf(at(2026, 12, 20))), logoOf(at(2026, 12, 20)).split('/').pop());
check('and the standard logo on December 19, 2026 and on January 1, 2027', /\/emupedia-logo\.svg$/.test(logoOf(at(2026, 12, 19))) && /\/emupedia-logo\.svg$/.test(logoOf(at(2027, 1, 1))));
check('the rest of the block is the same in both seasons', aboutEmupedia(at(2026, 12, 20)).replace(/src="[^"]+"/, '') === aboutEmupedia(at(2026, 12, 19)).replace(/src="[^"]+"/, '') && aboutEmupedia(at(2026, 12, 20)).includes('data-about="emupedia"') && aboutEmupedia(at(2026, 12, 20)).includes('<h3>Emupedia</h3>'));
check('without a date, today\'s decides', logoOf(undefined) === logoOf(new Date()));

// the files: both are there, and the page names each with its whole name in asset('...'), which is how a game's pack finds the files that its modules show (the packs of the games that name them)
for (const name of ['emupedia-logo.svg', 'emupedia-logo-xmas.svg']) {
  const text = fs.existsSync(path.join(web, name)) ? fs.readFileSync(path.join(web, name), 'utf8') : '';
  check(`web/${name} is an SVG with nothing in it that runs or is fetched`, /^<svg[ >]/.test(text) && !/<script|<image|href=|foreignObject|url\(\s*['"]?https?:/i.test(text), `${text.length} characters`);
}
const named = [...fs.readFileSync(path.join(web, 'dom.js'), 'utf8').matchAll(/\basset\(\s*['"]([^'"`$]+)['"]\s*\)/g)].map((match) => match[1]);
check('dom.js names both logos with their whole names in asset(), as the packs of the games look for them', named.includes('emupedia-logo.svg') && named.includes('emupedia-logo-xmas.svg'));
check('the old PNG is no longer named or kept', !named.includes('emupedia-logo.png') && !fs.existsSync(path.join(web, 'emupedia-logo.png')));

// the bar and the minimal bar have the logo of the date, as About Emupedia has
const barLogos = (date) => { const html = stageHtml(date); const file = (id) => /src="([^"]+)"/.exec(new RegExp(`id="${id}"[^>]*><img class="bar-logo" src="[^"]+"`).exec(html)?.[0] ?? '')?.[1]?.split('/').pop(); return [file('b-logo'), file('b-mini')]; };
for (const [date, file, what] of [[at(2026, 12, 19), 'emupedia-logo.svg', 'December 19, 2026'], [at(2026, 12, 20), 'emupedia-logo-xmas.svg', 'December 20, 2026'], [at(2026, 12, 31, 23, 59), 'emupedia-logo-xmas.svg', 'December 31, 2026'],
  [at(2027, 1, 1, 0, 0), 'emupedia-logo.svg', 'January 1, 2027'], [at(2028, 12, 19), 'emupedia-logo-xmas.svg', 'December 19, 2028 (a leap year)'], [at(2028, 12, 18), 'emupedia-logo.svg', 'December 18, 2028']]) {
  const got = barLogos(date);
  check(`the bar's logo and the minimal bar's are ${file} on ${what}`, got[0] === file && got[1] === file, got.join(', '));
}
check('the stage is the same in every season but for the two logos', stageHtml(at(2026, 12, 20)).replaceAll('emupedia-logo-xmas.svg', 'L') === stageHtml(at(2026, 6, 1)).replaceAll('emupedia-logo.svg', 'L'));
check('without a date the stage has the logo of today', stageHtml() === stageHtml(new Date()));
process.exit(failed ? 1 : 0);

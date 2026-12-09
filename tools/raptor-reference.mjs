// Shows that a change of the shell leaves Raptor's page as it is.  It runs the built site of the Raptor port in Chrome, starts the shareware game, and writes down
// what the shell makes of the page: the stage, the settings model, the rows of the settings panel in every section, the choices the page keeps and what it
// says in the console.  Two such files are then compared.
//
//   node tools/raptor-reference.mjs --site=<the docs folder of emupedia-game-raptor> [--shell=<a folder of shell files>] --out=<json>
//   node tools/raptor-reference.mjs --compare <a.json> <b.json>
//
// --shell: the site is copied to a temporary folder and the files of that folder are laid over its shell/ (the build's other files in shell/ stay), so the working
// tree's web/ can run in Raptor's page without touching Raptor's repository.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchChrome, serveFolder, sleep } from './lib/chrome.mjs';

const option = (name) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

function copyInto(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name), target = path.join(to, entry.name);
    if (entry.isDirectory()) copyInto(source, target); else fs.copyFileSync(source, target);
  }
}

// what the page is asked, in the page: the parts of the stage that stay the same from one run to the next, and the rows of the panel
const READ = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const stage = document.querySelector('#stage').cloneNode(true);
  // what moves by itself: the numbers of the frame counter, the toast, the sizes the window gives, the bar's showing and hiding
  for (const id of ['stats', 'fps', 'toast']) { const e = stage.querySelector('#' + id); if (e) e.textContent = ''; }
  for (const e of stage.querySelectorAll('[style]')) e.removeAttribute('style');
  for (const e of stage.querySelectorAll('canvas')) { e.removeAttribute('width'); e.removeAttribute('height'); }
  for (const e of stage.querySelectorAll('[class]')) e.setAttribute('class', e.getAttribute('class').split(/\\s+/).filter((c) => !['bar-hidden', 'show', 'mini-hidden'].includes(c)).sort().join(' '));
  const rows = () => [...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange, #bar-panel .grp, #bar-panel .note, #bar-panel .pinfo, #bar-panel .sep, #bar-panel .ptext')].map((e) => ({
    cls: (e.getAttribute('class') || '').split(/\\s+/).filter((c) => c !== 'on').sort().join(' '),
    label: (e.querySelector('.rl') || e).textContent.replace(/\\s+/g, ' ').trim().slice(0, 160),
    value: e.querySelector('.rv') ? e.querySelector('.rv').textContent.trim() : '',
    checked: e.getAttribute('aria-checked'),
  }));
  document.querySelector('#b-settings').click();
  await wait(500);
  const sections = { '': rows() };
  // the key pictures of a list (How to play draws the keys with them): how many, and how many did not load (a file that is not there, a name that changed)
  const capPictures = {};
  const countCaps = async (label) => {
    const caps = [...document.querySelectorAll('#bar-panel img.cap')];
    await Promise.all(caps.map((i) => i.decode().catch(() => {})));
    if (caps.length) capPictures[label] = { count: caps.length, broken: caps.filter((i) => !i.complete || i.naturalWidth === 0).length };
  };
  const first = rows().filter((r) => r.cls.includes('go') && !r.cls.includes('back')).map((r) => r.label);
  for (const label of first) {
    const entry = [...document.querySelectorAll('#bar-panel .prow.go')].find((e) => e.querySelector('.rl').textContent.trim() === label);
    if (!entry) continue;
    entry.click();
    await wait(500);
    sections[label] = rows();
    await countCaps(label);
    // the lists that Controls opens (Mouse controls, Keyboard controls, Touch controls, Gamepad controls): the rows of each are a list of their own
    for (const name of ['Mouse controls', 'Keyboard controls', 'Touch controls', 'Gamepad controls']) {
      const sub = [...document.querySelectorAll('#bar-panel .prow.go')].find((e) => e.querySelector('.rl').textContent.trim() === name);
      if (!sub) continue;
      sub.click();
      await wait(500);
      sections[label + ' > ' + name] = rows();
      document.querySelector('#bar-panel .prow.back').click();
      await wait(500);
    }
    const back = document.querySelector('#bar-panel .prow.back');
    if (back) { back.click(); await wait(500); }
  }
  return {
    stageHtml: stage.outerHTML,
    modelHtml: document.querySelector('#settings-model').innerHTML,
    sections,
    capPictures,
    storageKeys: Object.keys(localStorage).sort(),
  };
})()`;

async function run({ site, shell, out }) {
  let folder = path.resolve(site), temporary = null;
  if (shell) {
    temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'raptor-site-'));
    copyInto(folder, temporary);
    copyInto(path.resolve(shell), path.join(temporary, 'shell'));
    folder = temporary;
  }
  const server = await serveFolder(folder);
  const chrome = await launchChrome({ port: 9340 + Math.floor(Math.random() * 50) });
  try {
    await chrome.navigate(`${server.url}index.html`);
    await chrome.waitFor(`!!document.querySelector('#play-shareware') && !document.querySelector('#shareware').hidden`, 60000, 'the shareware button');
    await chrome.evaluate(`document.querySelector('#play-shareware').click()`, { userGesture: true });
    await chrome.waitFor(`!!(window.__raptor && window.__raptor.running)`, 120000, 'the game to run');
    await sleep(1500);
    const read = await chrome.evaluate(READ);
    // the console, with every number set aside (frame rates, times)
    const consoleLines = [...new Set(chrome.logs.map((l) => l.replace(/\d+(\.\d+)?/g, '#')))].sort();
    // the address of the local server is a different port each time: the stage's pictures name it
    const site_ = (html) => html.replaceAll(server.url, 'http://SITE/');
    const result = { ...read, stageHtml: site_(read.stageHtml), modelHtml: site_(read.modelHtml), console: consoleLines };
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
    console.log(`${out}: ${Object.keys(result.sections).length} lists of rows, ${Object.values(result.capPictures).reduce((n, c) => n + c.count, 0)} key pictures, ${consoleLines.length} console lines, ${result.storageKeys.length} stored keys`);
  } finally {
    await chrome.close();
    await server.close();
    if (temporary) fs.rmSync(temporary, { recursive: true, force: true });
  }
}

function compare(aFile, bFile) {
  const a = JSON.parse(fs.readFileSync(aFile, 'utf8')), b = JSON.parse(fs.readFileSync(bFile, 'utf8'));
  const problems = [];
  // (the frame rate that the page measured for the display, "Smooth (display rate, 144 fps)", is the machine's and changes with its load: it is compared as a number of frames)
  const steady = (text) => text.replace(/\d+ fps/g, '# fps');
  for (const key of ['stageHtml', 'modelHtml']) if (steady(a[key]) !== steady(b[key])) problems.push(`${key} differs (${a[key].length} and ${b[key].length} characters)`);
  const labels = new Set([...Object.keys(a.sections), ...Object.keys(b.sections)]);
  for (const label of labels) {
    const x = steady(JSON.stringify(a.sections[label] ?? null)), y = steady(JSON.stringify(b.sections[label] ?? null));
    if (x !== y) problems.push(`the rows of "${label || 'the list of sections'}" differ:\n    ${x}\n    ${y}`);
  }
  if (JSON.stringify(a.capPictures ?? {}) !== JSON.stringify(b.capPictures ?? {})) problems.push(`the key pictures differ: ${JSON.stringify(a.capPictures ?? {})} and ${JSON.stringify(b.capPictures ?? {})}`);
  for (const [label, caps] of Object.entries(b.capPictures ?? {})) if (caps.broken) problems.push(`${caps.broken} of the ${caps.count} key pictures of "${label}" did not load`);
  if (JSON.stringify(a.storageKeys) !== JSON.stringify(b.storageKeys)) problems.push(`stored keys differ: ${a.storageKeys} and ${b.storageKeys}`);
  const only = (x, y) => x.filter((line) => !y.includes(line));
  if (only(a.console, b.console).length || only(b.console, a.console).length) problems.push(`console lines differ:\n    only in the first: ${JSON.stringify(only(a.console, b.console))}\n    only in the second: ${JSON.stringify(only(b.console, a.console))}`);
  if (problems.length) { console.log(`DIFFERENT: ${aFile} and ${bFile}\n  ${problems.join('\n  ')}`); return 1; }
  console.log(`the same: ${aFile} and ${bFile}`);
  return 0;
}

const args = process.argv.slice(2);
if (args[0] === '--compare') process.exit(compare(args[1], args[2]));
else if (option('site') && option('out')) await run({ site: option('site'), shell: option('shell'), out: option('out') });
else { console.error('usage: raptor-reference.mjs --site=<docs> [--shell=<folder>] --out=<json>  |  --compare <a.json> <b.json>'); process.exit(2); }

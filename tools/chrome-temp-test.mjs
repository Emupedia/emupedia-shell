// A Chrome that a check starts must leave nothing in the Temp folder.  A Chrome with a profile that is new installs the extensions that are registered for the Windows user and unpacks
// them in Temp (scoped_dir<pid>_<n>, <guid>.tmp), and a check that kills it a few seconds later does so in the middle of that: 20 to 50 MB left behind for every run.  Three switches
// stop it (NO_TEMP_LEFTOVERS in lib/chrome.mjs: no extensions, no component update, no background requests).  This test looks at three things:
//   - launchChrome has the three switches;
//   - no other file of tools/ starts Chrome by itself without them (a Chrome that is started with Playwright has them: its own defaults include them, unless ignoreDefaultArgs drops them);
//   - a real Chrome that is started and closed, as a check does it (once as soon as the page is up, once after three seconds), leaves nothing: it runs with a Temp folder of its own, which
//     must be empty afterwards.
// --headful starts the Chrome with a window (on a desktop of its own on Windows, see lib/chrome.mjs) instead of headless.   node tools/chrome-temp-test.mjs [--headful]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, sleep, NO_TEMP_LEFTOVERS, CHROME_EXE } from './lib/chrome.mjs';

const self = fileURLToPath(import.meta.url);
const headful = process.argv.includes('--headful');

// the child: the Chrome that a check starts and closes (the Temp folder it sees is the one that the parent made for it)
if (process.argv.includes('--child')) {
  const port = 9500 + Math.floor(Math.random() * 400);
  for (const [i, wait] of [0, 3000].entries()) {
    const chrome = await launchChrome({ port: port + i, headless: headful ? false : 'new' });
    await sleep(wait);
    await chrome.close();
  }
  process.exit(0);
}

let failed = false;
const check = (name, ok, detail = '') => { if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'FAIL '} ${name}${detail ? `  (${detail})` : ''}`); };

check('launchChrome has the three switches', ['--disable-extensions', '--disable-component-update', '--disable-background-networking'].every((s) => NO_TEMP_LEFTOVERS.includes(s)), NO_TEMP_LEFTOVERS.join(' '));

// every file of tools/ that starts a Chrome by itself
const tools = path.dirname(self);
const files = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (entry.name !== 'node_modules') walk(file); } else if (/\.(mjs|js|cjs|ps1|cmd|bat)$/.test(entry.name)) files.push(file);
  }
})(tools);
const own = new Set([self, path.join(tools, 'lib', 'chrome.mjs')]);
const starters = files.filter((f) => !own.has(f) && /chrome\.exe|--remote-debugging-port|--user-data-dir|chromium\.launch\(|launchPersistentContext/.test(fs.readFileSync(f, 'utf8')));
for (const f of starters) {
  const text = fs.readFileSync(f, 'utf8');
  const has = text.includes('NO_TEMP_LEFTOVERS') || ['--disable-extensions', '--disable-component-update', '--disable-background-networking'].every((s) => text.includes(s));
  const playwright = /chromium\.launch\(|launchPersistentContext/.test(text);
  check(`${path.relative(tools, f).replace(/\\/g, '/')} starts Chrome by itself and ${playwright ? 'keeps the defaults of Playwright (which have the three switches)' : 'has the three switches'}`,
    playwright ? !/ignoreDefaultArgs/.test(text) : has);
}
if (!starters.length) check('no file of tools/ starts Chrome by itself (launchChrome does)', true);

// a real Chrome, started and closed, with a Temp folder of its own
if (!fs.existsSync(CHROME_EXE)) {
  console.log(`skipped: no Chrome at ${CHROME_EXE} (CHROME in the environment names another)`);
} else if (headful && process.platform !== 'win32') {
  console.log('skipped: a window on a desktop of its own is a Windows thing');
} else {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shell-temp-test-'));
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(temp|tmp|tmpdir)$/i.test(k)));
    const run = spawnSync(process.execPath, [self, '--child', ...(headful ? ['--headful'] : [])], { env: { ...env, TEMP: root, TMP: root, TMPDIR: root }, encoding: 'utf8', timeout: 120000 });
    check(`Chrome was started and closed twice${headful ? ' (with a window)' : ''}`, run.status === 0, run.status === 0 ? '' : `${run.status} ${(run.stderr || run.error || '').toString().slice(0, 300)}`);
    const left = fs.readdirSync(root, { withFileTypes: true }).map((e) => e.name);
    check('nothing is left in its Temp folder', left.length === 0, left.slice(0, 8).join(' '));
  } finally {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
}
process.exit(failed ? 1 : 0);

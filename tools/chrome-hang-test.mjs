// A check must not wait for ever on its Chrome (lib/chrome.mjs): a check that hangs keeps whatever it holds (on a shared machine, everybody else's turn) and says nothing.  This test looks at:
//   - a page that asks before it is left ("Leave site?", which the shell's own page does once it has had a click) is left, and a confirm() that nobody answers is cancelled;
//   - a check that answers a dialog itself keeps its answer;
//   - a call that Chrome never answers fails, and says which one it was, and the next one still works;
//   - after close() a call fails at once, and nothing of the driver keeps the program running.   node tools/chrome-hang-test.mjs
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, serveFolder, CHROME_EXE } from './lib/chrome.mjs';
import fs from 'node:fs';

const self = fileURLToPath(import.meta.url);
const port = () => 9910 + Math.floor(Math.random() * 80);
const never = 'new Promise((resolve) => { window.held = resolve; })';           // (held, or Chrome may collect the promise and answer that it did)
/** What the promise gives, or 'no answer' after ms: this test must not hang where the driver does. */
const within = (ms, promise) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve('no answer'), ms);
  promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); resolve(`error: ${error.message}`); });
});

// the child: a check that is closed with a call still out, then calls once more, and ends by itself
if (process.argv.includes('--child')) {
  const chrome = await launchChrome({ port: port(), callLimitMs: 60000 });
  chrome.evaluate(never).catch(() => {});
  await chrome.close();
  console.log(await chrome.evaluate('1').then(() => 'answered', () => 'refused'));
} else if (!fs.existsSync(CHROME_EXE)) {
  console.log(`skipped: no Chrome at ${CHROME_EXE} (CHROME in the environment names another)`);
} else {
  let failed = false;
  const check = (name, ok, detail = '') => { if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'FAIL '} ${name}${detail ? `  (${detail})` : ''}`); };

  const site = await serveFolder(path.dirname(self), 0, {
    '/asks.html': '<!DOCTYPE html><title>asks</title><body style="height:100vh"><script>addEventListener("beforeunload", (e) => { e.preventDefault(); e.returnValue = ""; });</script>',
    '/next.html': '<!DOCTYPE html><title>next</title>',
  });
  const chrome = await launchChrome({ port: port(), callLimitMs: 6000 });
  const asked = [];
  let answerItself = false;
  chrome.onEvent((event) => {
    if (event.method !== 'Page.javascriptDialogOpening') return;
    asked.push(event.params.type);
    if (answerItself) setTimeout(() => chrome.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}), 200);
  });
  /** Closes a dialog that a failed check left open, so that the next check starts on a page that answers. */
  const clear = () => within(2000, chrome.send('Page.handleJavaScriptDialog', { accept: true }));
  try {
    await chrome.navigate(`${site.url}asks.html`);
    await chrome.waitFor('document.title === "asks"');
    for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x: 100, y: 100, button: 'left', clickCount: 1 });
    const went = await within(5000, chrome.navigate(`${site.url}next.html`));
    const title = await within(3000, chrome.evaluate('document.title'));
    check('a page that asks before it is left is left', asked.includes('beforeunload') && title === 'next', `asked: ${asked.join(' ') || 'nothing'}, ${went === 'no answer' ? 'navigate got no answer' : `title ${title}`}`);
    await clear();

    const cancelled = await within(5000, chrome.evaluate('confirm("delete?")'));
    check('a confirm that nobody answers is cancelled', cancelled === false, String(cancelled));
    await clear();

    answerItself = true;
    const accepted = await within(5000, chrome.evaluate('confirm("keep?")'));
    check('a check that answers a dialog itself keeps its answer', accepted === true, String(accepted));
    answerItself = false;
    await clear();

    const silent = String(await within(12000, chrome.evaluate(never)));
    check('a call that Chrome never answers fails and says which', /error: .*Runtime\.evaluate/.test(silent), silent);
    const after = await within(3000, chrome.evaluate('1 + 1'));
    check('the call after it works', after === 2, String(after));
  } finally {
    await chrome.close();
    await site.close();
  }

  const child = spawnSync(process.execPath, [self, '--child'], { encoding: 'utf8', timeout: 30000 });
  check('after close a call is refused and the program ends by itself', child.status === 0 && child.stdout.trim() === 'refused',
    child.error ? child.error.message : `status ${child.status}, ${child.stdout.trim() || 'no answer'}`);
  process.exit(failed ? 1 : 0);
}

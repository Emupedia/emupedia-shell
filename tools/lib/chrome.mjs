// What the browser checks of tools/ share: a Chrome of its own over the DevTools protocol, and a small static server.  Node 22 or later (the global WebSocket).
//
//   const site = await serveFolder('docs');                          // { url, port, close() }
//   const chrome = await launchChrome({ port: 9333 });              // { send, evaluate, navigate, logs, close }
//   await chrome.navigate(site.url);
//
// The Chrome has a profile of its own, no sound, the autoplay rules off, and a pointer lock that does nothing (a check must never take the mouse of the person
// running it).  CHROME in the environment names another executable.  A Chrome with a window (headless: false) is started on a desktop object of its own on Windows
// (start-on-desktop.ps1): it is not on the screen of the person running the check and cannot take their keyboard focus, which a window of Chrome that is kept in front does every few
// seconds.  SHELL_CHECKS_SAME_DESKTOP=1 in the environment starts it on their desktop instead, to look at it.  It leaves nothing in the Temp folder (see NO_TEMP_LEFTOVERS).
// No call waits for ever: one that Chrome has not answered after callLimitMs (five minutes) fails, and a dialog that the check leaves open for a second is answered.

import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.zip': 'application/zip', '.txt': 'text/plain', '.sf2': 'application/octet-stream',
};

/** Serves `folder` on 127.0.0.1 (port 0: any free one) and answers 404 for anything outside it.  virtual: { '/page.html': 'text' } adds pages that are not files.
 *  onRequest(path): told every path that is asked for. */
export function serveFolder(folder, port = 0, virtual = {}, onRequest = null) {
  const root = path.resolve(folder);
  const server = http.createServer((request, response) => {
    let url;
    try { url = decodeURIComponent(request.url.split('?')[0]); } catch { response.writeHead(400); return response.end('bad request'); }
    onRequest?.(url);
    if (url in virtual) { response.writeHead(200, { 'Content-Type': TYPES[path.extname(url)] || 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return response.end(virtual[url]); }
    if (url.includes('\\') || url.split('/').includes('..')) { response.writeHead(404); return response.end('not found'); }
    let file = path.join(root, url);
    if (url.endsWith('/')) file = path.join(file, 'index.html');
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404); return response.end('not found'); }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': fs.statSync(file).size, 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => {
    const { port: bound } = server.address();
    resolve({ url: `http://127.0.0.1:${bound}/`, port: bound, close: () => new Promise((done) => { server.closeAllConnections(); server.close(done); }) });
  }));
}

/** Starts a program on a desktop object of its own (Windows) and answers what a started process is here: { pid, stderr, kill() }. */
function startOnOwnDesktop(exe, args, desktop) {
  const script = fileURLToPath(new URL('./start-on-desktop.ps1', import.meta.url));
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], {
      env: { ...process.env, SHELL_CHECKS_EXE: exe, SHELL_CHECKS_ARGS: JSON.stringify(args), SHELL_CHECKS_DESKTOP: desktop }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    let out = '', err = '';
    ps.stdout.on('data', (chunk) => { out += chunk; });
    ps.stderr.on('data', (chunk) => { err += chunk; });
    ps.on('close', () => {
      const found = /PID=(\d+)/.exec(out);
      if (!found) return reject(new Error(`Chrome could not be started on a desktop of its own: ${err.slice(0, 500)}`));
      const pid = Number(found[1]);
      resolve({ pid, stderr: { on() { /* the output of a process that is not ours is not ours to read */ } }, kill() { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }); } catch { /* gone */ } } });
    });
  });
}

/** A Chrome with a profile that is new installs the extensions that are registered for the Windows user (a PDF reader's, for one) and unpacks them in the Temp folder (scoped_dir<pid>_<n>
 *  and <guid>.tmp), and a check that kills it after a few seconds does so in the middle of that, which Chrome never cleans up: 20 to 50 MB of Temp for every run.  A check needs no extension,
 *  no component update and no request that nobody asked for, so none of them is made (a Chrome that is closed a second after it starts still leaves a chrome_url_fetcher folder without the last two).
 *  Every Chrome that a tool of the shell or of a game starts without launchChrome must have them too (tools/chrome-temp-test.mjs looks). */
export const NO_TEMP_LEFTOVERS = ['--disable-extensions', '--disable-component-update', '--disable-background-networking'];
export const CHROME_EXE = CHROME;

/** Starts Chrome and connects to its page.  headless: 'new', 'old' or false for a window (on a desktop of its own on Windows, see above).  args are more Chrome switches.
 *  callLimitMs: how long a call may wait for its answer (a check that waits longer than five minutes for one says so here). */
export async function launchChrome({ port = 9333, profile, headless = 'new', args = [], callLimitMs = 5 * 60000 } = {}) {
  const dir = profile || fs.mkdtempSync(path.join(os.tmpdir(), 'shell-chrome-'));
  const chromeArgs = [
    ...(headless ? [`--headless=${headless}`] : []), `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...NO_TEMP_LEFTOVERS, '--window-size=1280,800', ...args, 'about:blank',
  ];
  const own = !headless && process.platform === 'win32' && !process.env.SHELL_CHECKS_SAME_DESKTOP;
  let stderr = '', process_ = null, target = null;
  // (the first Chrome on a new desktop of its own sometimes never answers, seen with the real engine and with nothing in it: it is started again, on the desktop that is there now, and that one does)
  for (let attempt = 0; attempt < (own ? 3 : 1) && !target; attempt++) {
    if (process_) { process_.kill(); await sleep(500); }
    process_ = own ? await startOnOwnDesktop(CHROME, chromeArgs, `shell-checks-${port}`) : spawn(CHROME, chromeArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    process_.stderr.on('data', (chunk) => { stderr += chunk; });
    for (let i = 0; i < 100 && !target; i++) {
      try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
      if (!target) await sleep(200);
    }
  }
  if (!target) { process_.kill(); throw new Error(`Chrome did not start: ${stderr.slice(0, 500)}`); }

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  let counter = 0, closed = false, unanswered = null;
  const waiting = new Map(), logs = [], listeners = [];
  socket.addEventListener('message', (message) => {
    const data = JSON.parse(message.data);
    if (data.id && waiting.has(data.id)) {
      const { ok, bad, limit } = waiting.get(data.id);
      waiting.delete(data.id);
      clearTimeout(limit);
      if (data.error) bad(new Error(data.error.message)); else ok(data.result);
      return;
    }
    // A dialog stops its page, and with it the call that raised it, until somebody answers.  A check that answers its own does so at once; one that is still open after a second is answered
    // here: a page that asks before it is left is left, a confirm or a prompt is cancelled.
    if (data.method === 'Page.javascriptDialogOpening') unanswered = setTimeout(() => send('Page.handleJavaScriptDialog', { accept: data.params.type === 'beforeunload' }).catch(() => {}), 1000);
    if (data.method === 'Page.javascriptDialogClosed') clearTimeout(unanswered);
    if (data.method === 'Runtime.consoleAPICalled') logs.push(`${data.params.type}: ${data.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    if (data.method === 'Runtime.exceptionThrown') logs.push(`exception: ${data.params.exceptionDetails.text} ${data.params.exceptionDetails.exception?.description ?? ''}`);
    for (const listener of listeners) listener(data);
  });
  const send = (method, params = {}) => new Promise((ok, bad) => {
    if (closed) return bad(new Error(`${method}: this Chrome was closed`));
    const id = ++counter;
    const limit = setTimeout(() => { waiting.delete(id); bad(new Error(`Chrome did not answer ${method} within ${callLimitMs / 1000} s`)); }, callLimitMs);
    waiting.set(id, { ok, bad, limit });
    socket.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'Element.prototype.requestPointerLock = function () { return Promise.resolve(); };' });

  return {
    send, logs,
    /** Calls fn with every protocol event (a request, a console message ...). */
    onEvent: (fn) => listeners.push(fn),
    /** The value of an expression in the page; a promise is awaited; an exception in the page throws here. */
    async evaluate(expression, { userGesture = false } = {}) {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    },
    async navigate(url) { await send('Page.navigate', { url }); },
    /** Ends this Chrome's graphics process, as a driver reset that takes it down does: its pages lose their WebGL contexts and what their 2D canvases showed.  Both say so, and come
     *  back empty.  (The command is the browser's, not the page's.  A Chrome that is to live through several needs --disable-gpu-process-crash-limit.) */
    async crashGpu() {
      const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      const browser = new WebSocket(webSocketDebuggerUrl);
      await new Promise((resolve) => browser.addEventListener('open', resolve, { once: true }));
      const answered = new Promise((resolve) => browser.addEventListener('message', resolve, { once: true }));
      browser.send(JSON.stringify({ id: 1, method: 'Browser.crashGpuProcess' }));
      await Promise.race([answered, sleep(2000)]);
      browser.close();
    },
    /** Polls an expression until it is truthy; throws after timeoutMs. */
    async waitFor(expression, timeoutMs = 30000, what = expression) {
      const end = Date.now() + timeoutMs;
      for (;;) {
        let value = false;
        try { value = await this.evaluate(expression); } catch { /* the page is not ready for it yet */ }
        if (value) return value;
        if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
        await sleep(25);                                                    // (looked at often: a check waits this way for every page it loads)
      }
    },
    async close() {
      closed = true;
      // (a timer that is left would keep the check's program running until it fires)
      clearTimeout(unanswered);
      for (const { limit } of waiting.values()) clearTimeout(limit);
      try { socket.close(); } catch { /* gone */ }
      try { execSync(`taskkill /PID ${process_.pid} /T /F`, { stdio: 'ignore' }); } catch { try { process_.kill(); } catch { /* gone */ } }
      if (!profile) {
        // the processes of Chrome let go of their files a little after the kill, and a page of a real game leaves 200 to 350 MB in the profile (the game's files, in IndexedDB): a folder that cannot be
        // removed yet is tried again for five seconds (55 of them, left behind by checks that ran, filled a disk)
        await sleep(300);
        try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); } catch { /* still held after five seconds: the temporary folder stays */ }
      }
    },
  };
}

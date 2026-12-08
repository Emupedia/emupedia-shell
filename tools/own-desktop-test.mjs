// A Chrome with a window that a check starts (launchChrome with headless: false) is on a desktop object of its own on Windows, and draws there:
//   - the windows of that desktop are those of Chrome (a window is on it, which the person running the check does not see, and cannot have the focus of);
//   - the page is drawn there (requestAnimationFrame goes on at the rate of a screen), which is what a game that is checked needs of a window.
// Windows only; elsewhere it says so and passes.   node tools/own-desktop-test.mjs
import { execFileSync } from 'node:child_process';
import { launchChrome } from './lib/chrome.mjs';

if (process.platform !== 'win32') { console.log('skipped: a desktop object of its own is a Windows thing'); process.exit(0); }

const PORT = 9341;
const ENUMERATE = `
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Desk {
  public delegate bool Callback(IntPtr window, IntPtr parameter);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr OpenDesktop(string name, int flags, bool inherit, uint access);
  [DllImport("user32.dll")] static extern bool EnumDesktopWindows(IntPtr desktop, Callback callback, IntPtr parameter);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  public static int Count(string name) {
    IntPtr desktop = OpenDesktop(name, 0, false, 0x0040);
    if (desktop == IntPtr.Zero) return -1;
    int n = 0;
    EnumDesktopWindows(desktop, delegate(IntPtr w, IntPtr p) { if (IsWindowVisible(w)) n++; return true; }, IntPtr.Zero);
    return n;
  }
}
'@
[Desk]::Count('shell-checks-${PORT}')`;

let failed = false;
const check = (name, ok, detail = '') => { if (!ok) failed = true; console.log(`${ok ? 'ok   ' : 'FAIL '} ${name}${detail ? `  (${detail})` : ''}`); };

const chrome = await launchChrome({ port: PORT, headless: false });
try {
  const windows = Number(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ENUMERATE], { encoding: 'utf8' }).trim());
  check('Chrome has a window on the desktop of its own, which is not the desktop of the person running the check', windows > 0, `${windows} visible windows on shell-checks-${PORT}`);
  const ticks = await chrome.evaluate(`new Promise((resolve) => { let n = 0; const end = performance.now() + 1000; const tick = () => { n++; if (performance.now() < end) requestAnimationFrame(tick); else resolve(n); }; requestAnimationFrame(tick); })`);
  check('the page is drawn on that desktop: about a screen\'s rate of frames in a second', ticks >= 20, `${ticks} frames`);
  check('the page can be driven as in any other Chrome', (await chrome.evaluate('6 * 7')) === 42);
} finally {
  await chrome.close();
}
process.exit(failed ? 1 : 0);

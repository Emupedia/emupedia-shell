// Checks web/cap-files.js (which picture of web/keys/ shows a key) and that web/keys/ is the set of key pictures of Kai Noack's speedflips, with the names it has there; no browser.
//   node tools/cap-files-test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { capFile } from '../web/cap-files.js';

const keysDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'keys');

// the files of single-keys-bordered/svg of keyboard-keys-speedflips, by name (the set is kept whole: a key that no game uses today is there for the next one)
const SPEEDFLIPS = ('0 1 2 3 4 5 6 7 8 9 a alt-right alt apostroph b backslash backspace bracket-close bracket-open c capslock comma-lt comma context-menu ctrl-2 ctrl cursor-down cursor-left cursor-right '
  + 'cursor-up d delete e end enter equals-plus esc f f1 f10 f11 f12 f2 f3 f4 f5 f6 f7 f8 f9 g h home i insert j k keypad-0 keypad-1 keypad-2 keypad-3 keypad-4 keypad-5 keypad-6 keypad-7 keypad-8 '
  + 'keypad-9 keypad-asterix keypad-enter keypad-minus keypad-period keypad-plus keypad-slash l locks m minus n num-lock o p page-down page-up pause period-gt power print q r s scroll-lock '
  + 'semicolon-dble shift-right shift slash-questionmark sleep spacebar specialkey-2 t tab u v w wake-up win x y z').split(' ');

// every key of a PC keyboard that the shell draws with a picture, by KeyboardEvent.code, and the file that shows it
const EXPECTED = {
  Escape: 'esc', Backspace: 'backspace', Tab: 'tab', CapsLock: 'capslock', ShiftLeft: 'shift', ShiftRight: 'shift-right', ControlLeft: 'ctrl', ControlRight: 'ctrl-2', AltLeft: 'alt', AltRight: 'alt-right',
  Space: 'spacebar', NumLock: 'num-lock', ScrollLock: 'scroll-lock', Pause: 'pause', PrintScreen: 'print', Home: 'home', End: 'end', PageUp: 'page-up', PageDown: 'page-down', Insert: 'insert',
  Delete: 'delete', ArrowUp: 'cursor-up', ArrowDown: 'cursor-down', ArrowLeft: 'cursor-left', ArrowRight: 'cursor-right', Minus: 'minus', Equal: 'equals-plus', BracketLeft: 'bracket-open',
  BracketRight: 'bracket-close', Semicolon: 'semicolon-dble', Quote: 'comma', Backquote: 'apostroph', Backslash: 'backslash', IntlBackslash: 'backslash', Comma: 'comma-lt', Period: 'period-gt',
  Slash: 'slash-questionmark', NumpadAdd: 'keypad-plus', NumpadSubtract: 'keypad-minus', NumpadMultiply: 'keypad-asterix', NumpadDivide: 'keypad-slash', NumpadDecimal: 'keypad-period',
  MetaLeft: 'win', MetaRight: 'win', OSLeft: 'win', OSRight: 'win', ContextMenu: 'context-menu',
};

const tests = {
  'web/keys/ holds the key pictures of speedflips, all of them, and no others': () => {
    const files = fs.readdirSync(keysDir).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)).sort();
    assert.deepEqual(files, [...SPEEDFLIPS].sort());
    assert.equal(fs.readdirSync(keysDir).length, SPEEDFLIPS.length, 'only the SVG files are there');
  },
  'a letter, a digit, a function key and a key of the number pad are the set\'s own files': () => {
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') assert.equal(capFile(`Key${letter}`), letter.toLowerCase());
    for (let n = 0; n <= 9; n++) { assert.equal(capFile(`Digit${n}`), String(n)); assert.equal(capFile(`Numpad${n}`), `keypad-${n}`); }
    for (let n = 1; n <= 12; n++) assert.equal(capFile(`F${n}`), `f${n}`);
  },
  'every other key has the file it has in the set': () => {
    for (const [code, file] of Object.entries(EXPECTED)) assert.equal(capFile(code), file, code);
  },
  'every file that a key is given is in web/keys/': () => {
    const codes = [...Object.keys(EXPECTED), ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => `Key${c}`), ...Array.from({ length: 10 }, (_, n) => [`Digit${n}`, `Numpad${n}`]).flat(),
      ...Array.from({ length: 12 }, (_, n) => `F${n + 1}`)];
    for (const code of codes) assert.ok(fs.existsSync(path.join(keysDir, `${capFile(code)}.svg`)), `${code} -> ${capFile(code)}.svg`);
  },
  'a key with no picture (the two tall Enters, F13 and above, a key of nobody) has none, so that it is drawn as text': () => {
    for (const code of ['Enter', 'NumpadEnter', 'F13', 'F24', 'Lang1', 'BrowserBack', '', undefined, null, 'KeyAA', 'Digit10', 'Numpad10']) assert.equal(capFile(code), null, String(code));
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try {
    run();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAIL ${name}\n     ${error.message.split('\n').join('\n     ')}`);
  }
}
console.log(failed ? `\n${failed} failed` : `\nall ${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

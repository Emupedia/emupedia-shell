// Loaded into a test with --import (tools/test.mjs): writes to the file that SHELL_TEST_DEPS names what the test loaded as a module or read of this repository, as
// paths from its root; a folder that was listed has a / at its end.

import fs from 'node:fs';
import { registerHooks, syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = process.env.SHELL_TEST_DEPS;
const reads = new Set();
/** What was read since the last call, for a test that records its parts one by one (tools/stage-check.mjs); nothing when the test is not recorded. */
export function takeReads() { const list = [...reads]; reads.clear(); return list; }

if (out) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const seen = new Set(), write = fs.writeFileSync;
  const note = (target, folder) => {
    if (typeof target !== 'string' && !(target instanceof URL)) return;
    const file = target instanceof URL || target.startsWith('file:') ? fileURLToPath(target) : path.resolve(target);
    const name = path.relative(root, file).replaceAll('\\', '/');
    if (!name || name.startsWith('..') || path.isAbsolute(name)) return;
    seen.add(folder ? `${name}/` : name);
    reads.add(folder ? `${name}/` : name);
  };
  const watch = (object, name, folder = false) => {
    const real = object[name];
    object[name] = function (target, ...rest) { note(target, folder); return real.call(this, target, ...rest); };
  };
  registerHooks({ load(url, context, nextLoad) { if (url.startsWith('file:')) note(url); return nextLoad(url, context); } });
  for (const name of ['readFileSync', 'existsSync', 'statSync', 'openSync', 'createReadStream']) watch(fs, name);
  for (const name of ['readFile', 'stat', 'open']) watch(fs.promises, name);
  watch(fs, 'readdirSync', true);
  watch(fs.promises, 'readdir', true);
  syncBuiltinESMExports();                                                  // (so that `import { readFileSync } from 'node:fs'` is watched too)
  process.on('exit', () => write(out, JSON.stringify([...seen].sort())));
}

// Checks web/zip.js (the ZIP writer and reader of Export data and Import data) with plain bytes, no browser.   node tools/zip-test.mjs
import assert from 'node:assert/strict';
import { makeZip, readZip } from '../web/zip.js';

const bytes = (text) => new TextEncoder().encode(text);
const text = (data) => new TextDecoder().decode(data);

const tests = {
  'a file comes back by its name, and its path in the ZIP file as well': async () => {
    const zip = makeZip([{ name: 'a/b/c.txt', bytes: bytes('deep') }, { name: 'd.txt', bytes: bytes('flat') }]);
    const got = await readZip(zip);
    assert.deepEqual(got.map((f) => [f.name, f.path, text(f.bytes)]), [['c.txt', 'a/b/c.txt', 'deep'], ['d.txt', 'd.txt', 'flat']]);
  },
  'the filter is told the name, the size and the path, and what it refuses is not unpacked': async () => {
    const zip = makeZip([{ name: 'hc/valve/save/quick.sav', bytes: bytes('one') }, { name: 'hl1/valve/save/quick.sav', bytes: bytes('three') }]);
    const asked = [];
    const got = await readZip(zip, (name, size, path) => { asked.push([name, size, path]); return path.startsWith('hl1/'); });
    assert.deepEqual(asked, [['quick.sav', 3, 'hc/valve/save/quick.sav'], ['quick.sav', 5, 'hl1/valve/save/quick.sav']]);
    assert.deepEqual(got.map((f) => [f.path, text(f.bytes)]), [['hl1/valve/save/quick.sav', 'three']]);
  },
  'a path packed with backslashes is given with slashes, and its name is the last part': async () => {
    const zip = makeZip([{ name: 'hc\\valve\\config.cfg', bytes: bytes('x') }]);
    const got = await readZip(zip);
    assert.deepEqual(got.map((f) => [f.name, f.path]), [['config.cfg', 'hc/valve/config.cfg']]);
  },
  'a filter that takes only the name, as Raptor\'s does, works as before': async () => {
    const zip = makeZip([{ name: 'SETUP.INI', bytes: bytes('[a]') }, { name: 'x/CHAR0001.FIL', bytes: bytes('pilot') }, { name: 'other.txt', bytes: bytes('no') }]);
    const got = await readZip(zip, (name) => /^(SETUP\.INI|CHAR\d{4}\.FIL)$/i.test(name));
    assert.deepEqual(got.map((f) => f.name), ['SETUP.INI', 'CHAR0001.FIL']);
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

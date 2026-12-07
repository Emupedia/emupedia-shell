// Checks web/zip.js (the ZIP writer and reader of Export data and Import data) with plain bytes, no browser.   node tools/zip-test.mjs
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { crc32, makeZip, readZip } from '../web/zip.js';

const bytes = (text) => new TextEncoder().encode(text);
const text = (data) => new TextDecoder().decode(data);

// a ZIP file with the entries as given, headers and all: { name, packed (the bytes as stored), method (0 or 8), size (what the header says they are when unpacked), crc }
function rawZip(entries) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const local = new Uint8Array(30 + name.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(8, e.method, true);
    lv.setUint32(14, e.crc, true); lv.setUint32(18, e.packed.length, true); lv.setUint32(22, e.size, true); lv.setUint16(26, name.length, true);
    local.set(name, 30);
    parts.push(local, e.packed);
    const entry = new Uint8Array(46 + name.length), cv = new DataView(entry.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(10, e.method, true);
    cv.setUint32(16, e.crc, true); cv.setUint32(20, e.packed.length, true); cv.setUint32(24, e.size, true); cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true);
    entry.set(name, 46);
    central.push(entry);
    offset += local.length + e.packed.length;
  }
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, central.reduce((n, c) => n + c.length, 0), true); ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const zip = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { zip.set(p, at); at += p.length; }
  return zip;
}
// how many bytes the browser's inflater has produced while fn runs
async function producedBy(fn) {
  const Real = globalThis.DecompressionStream;
  let produced = 0;
  globalThis.DecompressionStream = class {
    constructor(format) {
      const real = new Real(format);
      this.writable = real.writable;
      this.readable = real.readable.pipeThrough(new TransformStream({ transform(chunk, controller) { produced += chunk.length; controller.enqueue(chunk); } }));
    }
  };
  try { await fn(); } finally { globalThis.DecompressionStream = Real; }
  return produced;
}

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
  'a deflated entry that is larger than its header says stops being inflated at that size': async () => {
    const zeros = new Uint8Array(64 * 1048576);
    const zip = rawZip([{ name: 'bomb.sav', packed: deflateRawSync(zeros), method: 8, size: 1000, crc: 0 }]);
    let error = null;
    const produced = await producedBy(async () => { try { await readZip(zip); } catch (e) { error = e; } });
    assert.match(error?.message ?? '', /bomb.sav is damaged/);
    assert.ok(produced < 8 * 1048576, `the inflater produced ${produced} bytes for a header that said 1000`);
  },
  'a deflated entry that is smaller than its header says, or is not deflate at all, is damaged': async () => {
    const data = bytes('x'.repeat(100));
    const short = rawZip([{ name: 'short.txt', packed: deflateRawSync(data), method: 8, size: 500, crc: crc32(data) }]);
    await assert.rejects(readZip(short), /short.txt is damaged/);
    const junk = rawZip([{ name: 'junk.txt', packed: new Uint8Array([255, 255, 255, 255, 1, 2, 3]), method: 8, size: 100, crc: 0 }]);
    await assert.rejects(readZip(junk), /junk.txt is damaged/);
  },
  'a deflated entry of the size its header says comes back': async () => {
    const data = bytes('hello '.repeat(5000));
    const zip = rawZip([{ name: 'ok.txt', packed: deflateRawSync(data), method: 8, size: data.length, crc: crc32(data) }]);
    const got = await readZip(zip);
    assert.equal(text(got[0].bytes), text(data));
  },
  'the files that are wanted can not add up to more than the total': async () => {
    const zip = makeZip([1, 2, 3].map((n) => ({ name: `f${n}.bin`, bytes: new Uint8Array(100) })));
    await assert.rejects(readZip(zip, () => true, 1000, 250), /too large/);
    assert.equal((await readZip(zip, () => true, 1000, 300)).length, 3);
    assert.equal((await readZip(zip, (name) => name !== 'f3.bin', 1000, 250)).length, 2);              // (what is not wanted does not count)
  },
  'the default limits take a file of 70 MB (a SoundFont of Raptor\'s export), and a tighter limit of a game refuses it by name': async () => {
    const zip = makeZip([{ name: 'font.sf2', bytes: new Uint8Array(70 * 1048576) }]);
    assert.equal((await readZip(zip))[0].bytes.length, 70 * 1048576);
    await assert.rejects(readZip(zip, () => true, 8 * 1048576), /font\.sf2 is too large/);
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

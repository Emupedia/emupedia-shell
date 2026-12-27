// Checks how tools/test.mjs chooses what to run (tools/lib/affected.mjs), what it learns of a test's files (tools/lib/record-deps.mjs), and that serveFolder can
// say what a page asked for.  No browser.   node tools/affected-test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { changedChecks, checkNames, select } from './lib/affected.mjs';
import { serveFolder } from './lib/chrome.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ids = (result) => result.run.map((r) => r.id);

const SOURCE = `import x from './x.js';
const WAIT = 5;

const checks = {
  'the first': async () => {
    await x(1);
  },
  'the game\\'s second': async () => {
    await x(2);
  },
};

// about the third
checks['the third'] = async () => {
  await x(3);
};

let failed = 0;
`;

const TESTS = [{ id: 'a', own: ['tools/a-test.mjs'] }, { id: 'b', own: ['tools/b-test.mjs'] }];
const MAP = { a: ['web/a.js'], b: ['web/b.js', 'web/keys/'] };

const tests = {
  'a changed file runs the tests that read it, and no other': () => {
    assert.deepEqual(ids(select(['web/a.js'], MAP, TESTS)), ['a']);
    assert.deepEqual(ids(select(['README.md'], MAP, TESTS)), []);
    assert.deepEqual(ids(select([], MAP, TESTS)), []);
  },
  'a file in a folder that a test lists runs that test': () => {
    assert.deepEqual(ids(select(['web/keys/new.svg'], MAP, TESTS)), ['b']);
  },
  'a changed test runs itself, and a test that was never recorded always runs': () => {
    assert.deepEqual(ids(select(['tools/a-test.mjs'], MAP, TESTS)), ['a']);
    assert.deepEqual(ids(select(['web/a.js'], { a: ['web/a.js'] }, TESTS)), ['a', 'b']);
  },
  'each chosen test says why': () => {
    assert.equal(select(['web/a.js'], MAP, TESTS).run[0].why, 'web/a.js changed');
    assert.equal(select([], {}, TESTS).run[0].why, 'not recorded yet');
  },
  'a changed file of web/ or tools/ that no test reads is named, and other files are not': () => {
    assert.deepEqual(select(['web/a.js', 'web/lost.js', 'tools/gen.mjs', 'README.md'], MAP, TESTS).uncovered, ['web/lost.js', 'tools/gen.mjs']);
  },
  'a changed browser check is the only one named, a new one too': () => {
    assert.deepEqual(changedChecks(SOURCE, SOURCE), { shared: false, names: [] });
    assert.deepEqual(changedChecks(SOURCE, SOURCE.replace('x(2)', 'x(22)')), { shared: false, names: ['the game\'s second'] });
    assert.deepEqual(changedChecks(SOURCE, SOURCE.replace('x(3)', 'x(33)')), { shared: false, names: ['the third'] });
    const added = SOURCE.replace('let failed', `checks['a fourth'] = async () => {\n  await x(4);\n};\n\nlet failed`);
    assert.deepEqual(changedChecks(SOURCE, added), { shared: false, names: ['a fourth'] });
  },
  'the names of the browser checks are read from their file': () => {
    assert.deepEqual(checkNames(SOURCE), ['the first', 'the game\'s second', 'the third']);
  },
  'a change of what the checks share, or no earlier file, means all of them; comments and blank lines mean nothing': () => {
    assert.equal(changedChecks(SOURCE, SOURCE.replace('WAIT = 5', 'WAIT = 6')).shared, true);
    assert.equal(changedChecks(SOURCE, SOURCE.replace('let failed = 0', 'let failed = 1')).shared, true);
    assert.equal(changedChecks(null, SOURCE).shared, true);
    assert.deepEqual(changedChecks(SOURCE, SOURCE.replace('// about the third', '// about the 3rd\n')), { shared: false, names: [] });
  },
  'a test run under record-deps says which files of the shell it loaded and read': () => {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'deps-')), 'deps.json');
    try {
      const run = spawnSync(process.execPath, ['--import', pathToFileURL(path.join(root, 'tools/lib/record-deps.mjs')).href, 'tools/cap-files-test.mjs'], { cwd: root, env: { ...process.env, SHELL_TEST_DEPS: out }, encoding: 'utf8' });
      assert.equal(run.status, 0, run.stdout + run.stderr);
      const deps = JSON.parse(fs.readFileSync(out, 'utf8'));
      for (const file of ['tools/cap-files-test.mjs', 'web/cap-files.js', 'web/keys/']) assert.ok(deps.includes(file), `${file} in ${deps}`);
    } finally {
      fs.rmSync(path.dirname(out), { recursive: true, force: true });
    }
  },
  'serveFolder says what was asked for, a file that is not there too': async () => {
    const asked = [];
    const server = await serveFolder(path.join(root, 'web'), 0, { '/check.html': 'x' }, (url) => asked.push(url));
    try {
      for (const url of ['zip.js', 'no-such.js', 'check.html']) await (await fetch(server.url + url)).arrayBuffer();
    } finally {
      await server.close();
    }
    assert.deepEqual(asked, ['/zip.js', '/no-such.js', '/check.html']);
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);

// Runs the tests that a change can affect.   node tools/test.mjs [--all] [--list] [--base=<ref>]
//
// The change: what differs from <ref> (by default where the branch left origin/main, so what a push would send) with what is not committed, new files too.
// A test runs again when a file that it loaded or read the last time it ran changed, when it changed itself, or when it has not passed yet: each run writes that down
// in build/test-map.json, so the first run runs everything.  The Node tests (tools/*-test.mjs) run one by one, the browser checks of tools/stage-check.mjs in one
// Chrome, only the chosen ones.  The one-time checks of the scalers, which need other repositories, and the checks that run inside a game are not run.
//
// --all: everything, and the browser checks with Direct3D, which a player on Windows has (without it they use Chrome's OpenGL, which is much faster): for before
// a release.  --list: says what would run and why, and runs nothing.

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { changedChecks, checkNames, select } from './lib/affected.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAP = path.join(root, 'build', 'test-map.json');
const STAGE = 'tools/stage-check.mjs';
const ONE_TIME = ['scaler-test.mjs', 'pixelfilterjs-test.mjs'];
// what starts the Chrome of the browser checks: a change of it can change any of them
const CHROME = ['tools/lib/chrome.mjs', 'tools/lib/start-on-desktop.ps1'];
const RECORD_DEPS = pathToFileURL(path.join(root, 'tools', 'lib', 'record-deps.mjs')).href;

const option = (name) => process.argv.slice(2).find((a) => a === name || a.startsWith(`${name}=`));
const unknown = process.argv.slice(2).filter((a) => !/^(--all|--list|--base=.+)$/.test(a));
if (unknown.length) { console.error(`unknown argument ${unknown[0]}: node tools/test.mjs [--all] [--list] [--base=<ref>]`); process.exit(2); }

const git = (...args) => execFileSync('git', ['-C', root, '-c', 'core.quotepath=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1048576 });
const tryGit = (...args) => { try { return git(...args); } catch { return null; } };
const lines = (text) => text.split('\n').filter(Boolean);

const base = option('--base')?.slice('--base='.length) ?? tryGit('merge-base', 'HEAD', 'origin/main')?.trim() ?? 'HEAD';
const changed = [...new Set([...lines(git('diff', '--name-only', '--no-renames', base)), ...lines(git('ls-files', '--others', '--exclude-standard'))])].sort();
const map = fs.existsSync(MAP) ? JSON.parse(fs.readFileSync(MAP, 'utf8')) : {};

const nodeTests = fs.readdirSync(path.join(root, 'tools')).filter((f) => f.endsWith('-test.mjs') && !ONE_TIME.includes(f)).sort()
  .map((f) => ({ id: f, own: [`tools/${f}`, ...(/^(chrome-temp|own-desktop)-test\.mjs$/.test(f) ? CHROME : [])] }));
const source = fs.readFileSync(path.join(root, STAGE), 'utf8');
const stageTests = checkNames(source).map((name) => ({ id: `stage: ${name}`, name, own: CHROME }));

const files = Object.fromEntries(Object.entries(map).map(([id, entry]) => [id, entry.files]));
const chosen = select(changed, files, [...nodeTests, ...stageTests]);
const why = new Map(chosen.run.map((r) => [r.id, r.why]));
// (the file of the browser checks: a check that was written or changed runs, and all of them when what they share changed)
const edited = changed.includes(STAGE) ? changedChecks(tryGit('show', `${base}:${STAGE}`), source) : { shared: false, names: [] };
for (const test of stageTests) if (!why.has(test.id) && (edited.shared || edited.names.includes(test.name))) why.set(test.id, `${STAGE} changed`);
if (option('--all')) for (const test of [...nodeTests, ...stageTests]) why.set(test.id, '--all');

const runNode = nodeTests.filter((t) => why.has(t.id)), runStage = stageTests.filter((t) => why.has(t.id));
const seconds = (list) => Math.round(list.reduce((n, t) => n + (map[t.id]?.ms ?? 0), 0) / 1000);
console.log(`changed since ${base.slice(0, 9)}: ${changed.length ? changed.join(', ') : 'nothing'}`);
const recorded = [...nodeTests, ...stageTests].every((t) => map[t.id]);
console.log(`to run: ${runNode.length} of ${nodeTests.length} Node tests, ${runStage.length} of ${stageTests.length} browser checks${recorded ? ` (${seconds([...runNode, ...runStage])} of ${seconds([...nodeTests, ...stageTests])} s as last timed)` : ''}`);
// (before everything has been recorded, what no test reads is not known)
const uncovered = chosen.uncovered.filter((f) => f !== STAGE);
if (recorded && uncovered.length) console.log(`no test reads: ${uncovered.join(', ')}${uncovered.some((f) => f.startsWith('web/')) ? '  (for Raptor\'s page: tools/raptor-reference.mjs, by hand)' : ''}`);
if (changed.some((f) => /^native\/|^web\/.*(scaler|scalefx|lq-table|hqx)/.test(f))) console.log('scaler code changed: the one-time checks and the checks inside a game (tools/scaler-test.mjs, tools/scaler-gpu-check.js, ...) are run by hand');
if (option('--list')) {
  for (const t of [...runNode, ...runStage]) console.log(`  ${t.id}  (${why.get(t.id)})`);
  process.exit(0);
}

// what a run passes between its programs: under build/, not in Temp, so that a run that is stopped leaves nothing there
const temporary = path.join(root, 'build', 'test-run');
fs.rmSync(temporary, { recursive: true, force: true });
fs.mkdirSync(temporary, { recursive: true });
const save = () => fs.writeFileSync(MAP, `${JSON.stringify(map)}\n`);
const read = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
const failed = [];
const started = Date.now();
try {
  for (const test of runNode) {
    const deps = path.join(temporary, `${test.id}.json`), from = Date.now();
    const run = spawnSync(process.execPath, ['--import', RECORD_DEPS, `tools/${test.id}`], { cwd: root, env: { ...process.env, SHELL_TEST_DEPS: deps }, encoding: 'utf8', maxBuffer: 64 * 1048576 });
    const ms = Date.now() - from;
    console.log(`${run.status === 0 ? 'ok  ' : 'FAIL'}  ${test.id}  (${(ms / 1000).toFixed(1)} s)`);
    // (only a test that passed is remembered: one that failed may have stopped before it read what it reads)
    if (run.status === 0 && read(deps)) map[test.id] = { ms, files: read(deps) };
    else { delete map[test.id]; failed.push(test.id); console.log(`${run.stdout}${run.stderr}`.trim().split('\n').slice(-25).map((l) => `      ${l}`).join('\n')); }
    save();
  }
  if (runStage.length) {
    const only = path.join(temporary, 'only.json'), record = path.join(temporary, 'record.json');
    fs.writeFileSync(only, JSON.stringify(runStage.map((t) => t.name)));
    if (!option('--all')) console.log('browser checks with Chrome\'s OpenGL (much faster); --all uses Direct3D, as players on Windows have it');
    const run = spawnSync(process.execPath, ['--import', RECORD_DEPS, STAGE, `--record=${record}`, ...(runStage.length < stageTests.length ? [`--only-file=${only}`] : []), ...(option('--all') ? [] : ['--gl'])],
      { cwd: root, env: { ...process.env, SHELL_TEST_DEPS: path.join(temporary, 'stage.json') }, stdio: 'inherit' });
    const results = read(record) ?? {};
    for (const test of runStage) {
      const result = results[test.name];
      if (result?.ok) map[test.id] = { ms: result.ms, files: result.files };
      else { delete map[test.id]; failed.push(test.id); }
    }
    save();
    if (run.status !== 0 && !failed.some((id) => id.startsWith('stage: '))) failed.push(STAGE);
  }
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
console.log(`\n${runNode.length + runStage.length - failed.length} passed, ${failed.length} failed, in ${Math.round((Date.now() - started) / 1000)} s`);
for (const id of failed) console.log(`  FAIL  ${id}`);
process.exit(failed.length ? 1 : 0);

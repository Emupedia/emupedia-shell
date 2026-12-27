// Which tests a change can affect (tools/test.mjs).  A test is run again when a file changed that it loaded or read the last time it ran (build/test-map.json),
// when it changed itself, or when it was never recorded: no list is kept by hand.

const reads = (entry, file) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry);

/** changed: paths from the repository's root; map: { id: [files, and folders that are listed, ending in /] }; tests: [{ id, own: [the files that are the test] }].
 * Answers { run: [{ id, why }], uncovered: the changed files of web/ and tools/ that no test reads }. */
export function select(changed, map, tests) {
  const run = [], read = new Set();
  for (const { id, own } of tests) {
    const files = [...own, ...(map[id] ?? [])];
    const hits = changed.filter((file) => files.some((entry) => reads(entry, file)));
    for (const file of hits) read.add(file);
    if (!map[id]) run.push({ id, why: 'not recorded yet' });
    else if (hits.length) run.push({ id, why: `${hits[0]} changed` });
  }
  return { run, uncovered: changed.filter((file) => /^(web|tools)\//.test(file) && !read.has(file)) };
}

// tools/stage-check.mjs as blocks: a check starts at `checks['name'] =` (or at an entry `  'name': async` of the first object), and everything else that starts at
// the margin is shared by the checks.  Comments and blank lines are nothing.
function blocks(text) {
  const checks = new Map(), shared = [];
  let current = shared;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(\/\/|$)/.test(line)) continue;
    const name = /^checks\[(['"`])((?:\\.|(?!\1).)*)\1\]\s*=/.exec(line) ?? /^ {2}(['"])((?:\\.|(?!\1).)*)\1\s*:\s*async\b/.exec(line);
    if (name) { current = []; checks.set(name[2].replace(/\\(.)/g, '$1'), current); } else if (/^[^\s}\])`]/.test(line)) current = shared;
    current.push(line);
  }
  return { shared: shared.join('\n'), checks };
}

export const checkNames = (text) => [...blocks(text).checks.keys()];

/** What of the browser checks differs between two texts of the file: { shared: true } when what they share differs (or there is no earlier text), so that all of
 * them have to run; else the names of the checks that are new or written differently. */
export function changedChecks(before, after) {
  if (before === null) return { shared: true, names: [] };
  const a = blocks(before), b = blocks(after);
  if (a.shared !== b.shared) return { shared: true, names: [] };
  return { shared: false, names: [...b.checks].filter(([name, lines]) => a.checks.get(name)?.join('\n') !== lines.join('\n')).map(([name]) => name) };
}

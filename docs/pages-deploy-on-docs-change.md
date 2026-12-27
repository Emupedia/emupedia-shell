# Deploy GitHub Pages only when `docs/` changes

For an AI session working on one of Emupedia's ports that publishes `docs/` from its `wasm-port` branch. It is kept here, in the Emupedia Shell, because it applies to every port: `docs/` below is the port's folder, not the shell's. The goal: a push deploys the site when it changes `docs/`, and not otherwise. The Halo port has done this and tested it (2026-12-27); its file is
[`.github/workflows/pages.yml`](https://github.com/Emupedia/emupedia-game-halo1/blob/wasm-port/.github/workflows/pages.yml).

It is two changes: one new workflow file, and the repository's Pages source going from "Deploy from a branch" to "GitHub Actions".

**Ask your user before you push and before you change any repository setting.** This document is not their approval.

## Pros and cons

Pros:

- A push that does not change `docs/` deploys nothing. Publishing from a branch deploys on every push, and a deployment gives every file a new `Last-Modified` and `ETag`, changed or not, so a browser asking about its cached copy downloads the same file again. On Halo, a push of
  two documentation files did that to the whole site.
- One job instead of three: 16 to 25 seconds of runner time a deployment, against 22 to 31 for GitHub's own workflow.
- What triggers a deployment is a file in the repository, and there is a button to run it by hand.
- It costs nothing. The ports are public and will stay so, standard GitHub-hosted runners are free for public repositories, and GitHub reported 0 billable time for Halo's runs.

Cons:

- One more file to keep, with three action versions that age. GitHub keeps its own workflow up to date.
- The Pages source is a setting, not part of the repository. A push cannot restore it, and a new fork does not carry it.
- GitHub's path filter reads only so many changed files. On a very large push, such as a rebase, the deployment can be skipped with no error: check that it ran.
- A push that changes only `pages.yml` does not deploy.
- `[skip ci]` in a commit message now skips publishing. Never put it on a commit that changes `docs/`.
- Files and folders whose names start with a dot are not uploaded. Set `include-hidden-files: true` if the page fetches one.
- No Jekyll processing. This changes nothing where `docs/.nojekyll` exists.
- In a fork, the push that adds the workflow can start upstream's workflows ("The fork trap", below).

The gain is small where a service worker keeps the site's files (those visitors download nothing again either way) or where almost every push changes `docs/`.

## Check before you change anything

```bash
R=repos/Emupedia/<repository>
gh api $R --jq '{private, fork}'                                  # private: false
gh api $R/pages --jq '{build_type, source}'                       # legacy, wasm-port, /docs
gh api $R/environments/github-pages/deployment-branch-policies --jq '[.branch_policies[].name]'   # has wasm-port
gh api $R/actions/workflows --jq '.workflows[] | "\(.state) \(.path)"'   # what GitHub lists
ls .github/workflows                                              # can hold files that GitHub does not list
git ls-files docs | grep -E '(^|/)\.'                             # dot files, which are not uploaded
git ls-files -s docs | grep -E '^(120000|160000)'                 # links or submodules: expect none
grep -s 'filter=lfs' .gitattributes docs/.gitattributes           # Git LFS: expect none
```

What GitHub showed on 2026-12-27 for the ports that had not made the change then. All are public forks that publish `wasm-port`, `/docs`, have `docs/.nojekyll` and no links or submodules in `docs/`, and had run no workflow but GitHub's Pages one:

| Port | `docs/` | Upstream's workflow files | Of those, a push to `wasm-port` would run |
|---|---|---|---|
| `emupedia-game-raptor` | 222 files, 26 MB | none | none |
| `emupedia-game-quake2` | 198 files, 6 MB | none | none |
| `emupedia-game-half-life1` | 222 files, 13 MB | `c-cpp.yml` | `c-cpp.yml` |
| `emupedia-game-tyrian` | 284 files, 17 MB | `linux.yml`, `macos.yml`, `windows.yml` | all three |
| `emupedia-game-future-cop-lapd` | 373 files, 34 MB | `build.yml`, `macos-app.yml` | none (tags, or by hand) |

Their other dot files in `docs/` are `.gitattributes` and, in Tyrian, `.gitignore`, which the site does not need. All of them but Quake II have made the change since.

## The fork trap

GitHub's documentation says a fork's workflows stay off until someone enables them in its Actions tab. Do not count on it. On 2026-12-27 neither Half-Life nor Tyrian had run any workflow but GitHub's Pages one, and on each the push that added `pages.yml`, and changed nothing else, ran upstream's `push`
workflows at once. Half-Life's ends by deleting a release and creating it again.

So before the push, read each file in `.github/workflows`: what it does on a push, and whether that publishes or deletes anything. Right after the push, look for its runs (they take some seconds to show; GitHub's "pages build and deployment" is expected), cancel upstream's, and turn off each of upstream's files:

```bash
gh api "$R/actions/runs?head_sha=$(git rev-parse HEAD)" --jq '.workflow_runs[] | "\(.id) \(.name) \(.status)"'
gh run cancel <id> -R Emupedia/<repository>                # each of upstream's runs
gh workflow disable <file>.yml -R Emupedia/<repository>    # each of upstream's files, also one that did not run
```

If `pages.yml` is not listed after the push, or running it by hand is refused, workflows are off for the fork: have the owner enable them, and turn off upstream's before any other push.

Turning a workflow off holds for that file name on every branch. A new upstream workflow file that a rebase or a branch sync brings in starts out on: after one, look at `gh api $R/actions/workflows` again.

## Steps

1. Add `.github/workflows/pages.yml` (below). If upstream already has a file of that name, use another name and another `concurrency` group.
2. Commit it and push it by itself, with no change to `docs/`. In a fork, deal with upstream's runs at once ("The fork trap"). GitHub's branch build deploys one last time; wait for it to finish.
3. `gh api $R/actions/workflows` should now list `active .github/workflows/pages.yml`. If it does not, or step 5 is refused, see "The fork trap".
4. Change the source (needs admin rights on the repository; the owner can also do it in Settings, Pages, Source):

   ```bash
   gh api -X PUT $R/pages -f build_type=workflow
   gh api $R/pages --jq .build_type          # workflow
   ```

5. Run it once, right away:

   ```bash
   gh workflow run pages.yml --ref wasm-port -R Emupedia/<repository>
   sleep 10
   id=$(gh run list -R Emupedia/<repository> --workflow pages.yml --limit 1 --json databaseId --jq '.[0].databaseId')
   gh run watch "$id" -R Emupedia/<repository> --exit-status          # exit 0
   ```

6. Check the live site with the script below: every file identical.
7. Say in the port's README how the site is published now.

## The workflow file

```yaml
# The site: GitHub Pages serves docs/. It is deployed by this workflow, not
# from the branch, so that a push that does not change docs/ does not deploy
# it again (a deployment gives every file a new Last-Modified and ETag, and a
# browser that asks about its copy then downloads the same file again).
# A push that changes only this file does not deploy either: run it by hand.
name: Pages

on:
  push:
    branches: [wasm-port]
    paths:
      - "docs/**"
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deploy.outputs.page_url }}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/upload-pages-artifact@v5
        with:
          path: docs
      - id: deploy
        uses: actions/deploy-pages@v5
```

## Test it

Make each push, wait a minute, then look at the runs of its commit:

```bash
gh api "$R/actions/runs?head_sha=$(git rev-parse HEAD)" --jq '.workflow_runs[] | "\(.name) \(.event) \(.conclusion)"'
```

| Push | Expect |
|---|---|
| A change outside `docs/` | nothing |
| A new throwaway file, `docs/deploy-check.txt` | one run, `Pages push success`; the address serves the file (about 30 seconds after the push on Halo) |
| That file removed | one run; the address gives 404 |

None of them should show a "pages build and deployment" run. Use a new file that nothing refers to, and do not edit a real one: a service worker that checks its files' hashes (Halo's does) refuses a build whose file does not match.

## Check the live site

Save as `verify-pages.mjs` outside the repository and run `node verify-pages.mjs <repository folder> https://emupedia.net/<repository>/` with the pushed commit checked out. It hashes in memory and saves nothing.

```js
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const [repo, site] = process.argv.slice(2);
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { maxBuffer: 1024 ** 3 });
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const head = git('rev-parse', 'HEAD').toString().trim();
const files = git('ls-tree', '-r', '-z', '--name-only', 'HEAD', 'docs').toString().split('\0').filter(Boolean)
	.map((path) => path.slice('docs/'.length))
	.filter((path) => !path.split('/').some((part) => part.startsWith('.')));

const different = [];
let next = 0;
async function worker() {
	while (next < files.length) {
		const file = files[next++];
		const address = site + file.split('/').map(encodeURIComponent).join('/') + '?check=' + head.slice(0, 9);
		const response = await fetch(address);
		const live = Buffer.from(await response.arrayBuffer());
		if (response.status !== 200 || sha(live) !== sha(git('cat-file', 'blob', `${head}:docs/${file}`))) {
			different.push(`${file}: HTTP ${response.status}`);
		}
	}
}
await Promise.all(Array.from({ length: 4 }, worker));
console.log(`${files.length} files, ${different.length} different`);
different.slice(0, 20).forEach((line) => console.log('  ' + line));

const missing = await fetch(site + 'no-such-page-' + head.slice(0, 9));
console.log(`a missing address: HTTP ${missing.status}`);
```

## Going back

Not tried on Halo. Set the source back to the branch, and remove `pages.yml` in the same sitting, so that two things do not deploy:

```bash
gh api -X PUT $R/pages -f build_type=legacy -f 'source[branch]=wasm-port' -f 'source[path]=/docs'
```

## GitHub's documentation

- [Publishing sources for Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [Path filters](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
- [Skipping workflow runs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs)
- [Turning workflows off and on](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)
- [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

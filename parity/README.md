# Parity harness

systo must run the same tasks and get the same cache hits and misses as
Turborepo, and must never report a cache hit that Turborepo would not. This
harness checks that. It runs scenarios (a fixture monorepo plus a list of
steps: run, edit, set env, delete, read) against a runner, normalizes what
happened into a runner-independent JSON, and compares the results.

The harness is plain Node.js (TypeScript run directly by Node, no build step,
no dependencies besides the pinned `turbo`).

## Pinned Turborepo

**turbo 2.11.17**, the newest 2.x release on 2026-12-28, pinned exactly in
`parity/package.json` and `parity/pnpm-lock.yaml`. The harness refuses to run
if `node_modules/.bin/turbo --version` is anything else.

Upgrading is deliberate, one tracked step at a time: change the version in
`package.json`, `pnpm install`, re-record the baselines
(`--record`), review the baseline diff in the commit, and update this section.
`--turbo-bin <path>` runs another turbo binary without the version check, for
trying an upgrade before committing to it.

## Requirements

- Node.js ≥ 22.18 (runs `.ts` files directly; tested with Node 26 on macOS and
  22.24 on Linux)
- pnpm (tested with 10.4.1). Most fixtures are pnpm workspaces and turbo runs
  their scripts with `pnpm run`.
- npm (tested with 11.19.0) for the `npm` fixture.
- git

```sh
cd parity && pnpm install
```

## Running

```sh
node parity/run.ts --runner turbo                # all scenarios against turbo
node parity/run.ts --runner turbo filter env-declared   # only some scenarios
node parity/run.ts --repeat 2                    # run each scenario twice, fail if they differ
node parity/run.ts --record                      # write baselines/turbo/*.json
node parity/run.ts --runner systo --baseline      # compare systo against the committed turbo baselines
node parity/run.ts --compare turbo,systo          # run both now and compare
node parity/run.ts --runner systo --baseline --expected-failures parity/expected-failures.json
node --test parity/test/*.test.ts                # unit tests of the harness
node parity/test/selftest.ts                     # self-test of the harness (fake systos, ~30 s)
node parity/run.ts --list                        # list scenarios
node parity/run.ts --help                        # all options
```

Exit codes: `0` everything equal, `1` a difference, a flaky result or a runner
that contradicts what really executed, `2` usage or harness error (including
"runner binary not found", so a missing systo never passes).

Useful options: `--work-dir <dir>` (or `$PARITY_WORK_DIR`) for where temp repos
go, `--keep` to keep them, `--verbose` to print runner output, `--out <dir>`
to write every result as JSON, `--no-inputs` / `--no-artifacts` to compare
less while systo is incomplete.

All nineteen scenarios take about 30 s against turbo on an Apple Silicon Mac.

## What is compared

For each `run` step:

| field | source |
|---|---|
| task set (`pkg#task`) | runner report |
| cache `hit` / `miss` per task | runner report |
| direct dependencies per task | runner report |
| input files per task (paths relative to the package) | runner report |
| exit code | the runner process |
| scripts that really executed | the fixture scripts append `pkg#task` to `.parity-exec.log` |
| artifacts: every git-ignored file after the run, with a content hash | the harness reads the repo |

`dry` steps compare the task set, predicted cache status, dependencies and
inputs from `--dry=json`, and fail if anything executed. `read` steps compare
a file's content (or that it is missing).

Hash values are never compared: systo is free to hash differently, it only has
to agree on hit and miss.

Independent of any comparison, a runner fails a scenario if it reports a hit
for a task whose script ran, a miss for a task whose script did not run, or
runs a task it does not report. That catches a lying report even without a
second runner.

### How turbo results are read

`run` steps use `turbo run <args> --summarize --cache-dir=<per-scenario dir>
--ui=stream`. The summary in `<repo>/.turbo/runs/<id>.json` describes the run
that really happened: `tasks[].taskId`, `cache.status` (`HIT`/`MISS`),
`dependencies`, and `inputs` (a map of file → git hash; we keep the paths).

`dry` steps use `turbo run <args> --dry=json`, which has the same task shape on
stdout but only predicts the cache status.

The human-readable output is not parsed: its format is not stable and the
summary carries everything we compare. `--summarize` was chosen over
`--dry=json` for run steps because only it reflects what was actually replayed
or executed. The design doc names `--dry=json` as the comparison tool; it is
covered too, through `dry` steps.

### Isolation and reproducibility

- Every scenario run gets a fresh directory: the fixture is copied in,
  `git init`, and committed once with fixed author, committer and dates
  (`GIT_CONFIG_GLOBAL=/dev/null`), so the commit and the file hashes are the
  same every time.
- Each scenario run gets its own cache dir (`--cache-dir`), so nothing carries
  over between scenarios, runners or repeats.
- The runner gets a constructed environment, not the caller's: `PATH`, a temp
  `HOME`, `TMPDIR`, `LANG=C`, `NO_COLOR=1`, `TURBO_TELEMETRY_DISABLED=1`,
  `TURBO_NO_UPDATE_NOTIFIER=1`, `DO_NOT_TRACK=1`, the git variables above, plus
  the scenario's `env`/`setEnv`. A stray `API_URL` or `CI=1` in your shell
  can't change a result.
- Temp repos are deleted on success and kept (with the path printed) after a
  harness error or with `--keep`.

## Scenarios

| scenario | what it pins down |
|---|---|
| `chain-cold` | `^build` chain and `test → build`: cold run misses all; `--dry=json` before predicts all misses, after predicts all hits |
| `second-run-cached` | an unchanged second run is fully cached and executes nothing; adding a new task to the run misses only that task |
| `edit-package-source` | editing `lib-ui` misses `lib-ui` + `web` only; editing the leaf `web` misses only `web`; a new untracked file is an input; deleting it again hits the old cache entry |
| `inputs-excluded` | `lint` has `inputs: ["src/**"]`: a README edit misses `build` (default inputs) but not `lint` |
| `outputs-restored` | delete every `dist/` and `out/`, run again: all hits, outputs restored with identical content |
| `env-declared` | changing `API_URL` (in `env`) misses; going back hits; unsetting it is a different value |
| `env-undeclared` | strict mode: an undeclared var is not passed to the script and causes no miss |
| `env-mode-loose` | `--env-mode=loose` and `envMode: "loose"`: undeclared vars reach the script and cause no miss, `env` is still hashed, the mode is part of the hash, the flag wins over turbo.json |
| `framework-inference` | a package depending on `next` hashes `NEXT_PUBLIC_*`, one on `vite` hashes and receives `VITE_*`; an aliased dependency and a plain package don't; `globalEnv` `!VITE_SECRET_*` opts out; `--framework-inference=false` is hashed and turns it off |
| `filter` | `pkg...`, `...pkg`, `...^pkg`, `!pkg`, `./apps/*` |
| `package-extends` | `apps/docs/turbo.json` with `extends: ["//"]` replaces `outputs` and `env`; editing it misses |
| `lockfile-change` | moving `web`'s external dependency in `pnpm-lock.yaml` misses only `web`; a whitespace-only lockfile edit misses nothing |
| `global-deps` | editing a `globalDependencies` file misses all; another root file misses none; a root `turbo.json` edit that doesn't change the task definitions misses none |
| `root-shadow` | intended DIFF: turbo folds root internal dependency files by relative path and misses shadowed edits; systo keeps package prefixes and misses all tasks |
| `outputs-env-options` | negated output `!dist/tmp/**` is not restored; `passThroughEnv` reaches the script but is not hashed; `--force` executes and reports misses; `globalEnv` change misses all |
| `inputs-options` | `inputs: ["$TURBO_DEFAULT$", "!**/*.md"]`; a `lib#gen` dependency in `dependsOn`; `cache: false` misses every time |
| `failing-task` | a failed task is not cached; without `--continue` its dependents don't run (and aren't reported); with `--continue` they do |
| `no-script-gap` | `app → mid → lib` where `mid` has no `bundle` script: changes in `lib` *and in `mid`* still miss `app#bundle` |
| `npm-workspace` | npm workspaces: packages from `workspaces`, internal `"*"` deps form the `^build` chain; dry, cached second run, edits, restored outputs, `--filter=npm-ui...` |
| `workspace-protocol` | intended DIFF: pnpm links scoped exact `workspace:@scope/extra@8.0.1`; systo adds the edge turbo drops, while other `workspace:` forms and `npm:` aliases agree |
| `jsonc-config` | `turbo.jsonc` with comments and trailing commas builds and caches like `turbo.json` |
| `root-first-build` | a package `build` depends on `//#build`: turbo accepts `["^build", "//#build"]` and runs the root script before the package script |
| `npm-lockfile-change` | `package-lock.json` is parsed: moving `npm-site`'s `is-number` misses only `npm-site`; a whitespace edit misses nothing; `globalDependencies` misses all |

The recorded turbo results are in `baselines/turbo/<scenario>.json`; run any
scenario to see them as a table.

### Turbo 2.11.17 behaviour worth knowing (from the baselines)

- `--filter=lib-ui...` means lib-ui **and its dependencies**;
  `--filter=...lib-ui` means lib-ui and its dependents.
- A task's inputs always include `package.json`, and the package `turbo.json`
  if there is one, even when `inputs` is set (`lib-ui#lint` with
  `inputs: ["src/**"]` hashes `package.json` and `src/index.ts`).
- A task's hash includes its dependencies' hashes: changing `API_URL` misses
  `docs#build` although docs replaced `env` with `["DOCS_VAR"]`, because its
  `lib-core#build` dependency missed.
- Untracked, not ignored files are inputs. Ignored files (`dist/`, `out/`) are not.
- The lockfile is parsed, not hashed as a file: whitespace changes miss
  nothing, a version change misses only the packages that use the dependency.
- Editing the root `turbo.json` without changing the resolved task definition
  misses nothing.
- Strict env mode is the default: undeclared variables never reach the script.
- A task whose package lacks the script is a no-op node in the graph. It is
  listed in `--dry=json` with `command: "<NONEXISTENT>"` but left out of the
  run summary. Its dependents still list it (`app#bundle` depends on
  `mid#bundle`), and its package's files still feed their hashes: editing
  `mid/src` misses `app#bundle`. The harness drops such tasks from the task
  set for both runners but keeps them in dependency lists.
- `--continue` runs dependents of a failed task; their hash only depends on
  the failed task's inputs, so they can be cache hits.
- `cache: false` tasks are reported as `MISS` on every run.

## Adding a scenario

Create `scenarios/<name>.json`:

```json
{
  "description": "one line: what behaviour this pins down",
  "fixture": "basic",
  "env": { "API_URL": "one" },
  "steps": [
    { "run": ["build"] },
    { "append": "packages/lib-ui/src/index.ts", "content": "export const x = 1;\n" },
    { "run": ["build", "--filter=web"], "note": "notes are for readers only" },
    { "read": "apps/web/dist/index.txt" }
  ]
}
```

Step kinds (exactly one per step, plus an optional `note`):

| step | effect |
|---|---|
| `{ "run": [args] }` | `<runner> run <args>`; the harness adds `--summarize`, `--cache-dir` and, for turbo, `--ui=stream` |
| `{ "dry": [args] }` | `<runner> run <args> --dry=json` |
| `{ "write": path, "content": s }` | create or overwrite a file |
| `{ "append": path, "content": s }` | append to an existing file |
| `{ "copy": "assets/x", "to": path }` | copy `scenarios/assets/x` into the repo |
| `{ "delete": path }` | `rm -rf` an existing path |
| `{ "setEnv": { "K": "v" } }` / `{ "unsetEnv": ["K"] }` | change the env for later steps |
| `{ "read": path }` | record the file's content (or `null`) |

Paths are relative to the repo root. Unknown keys, absolute paths and `..`
are rejected when the scenario loads.

Then run it twice to make sure it is stable, and record the baseline:

```sh
node parity/run.ts --repeat 2 <name> && node parity/run.ts --record <name>
```

Review the printed table: the baseline is whatever turbo did, not what the
notes say, so check that it matches your intent before committing.

### Fixtures

- `fixtures/basic`: a pnpm workspace with `packages/lib-core`,
  `packages/lib-ui` (→ lib-core), `apps/web` (→ lib-ui, plus the external
  `is-number`) and `apps/docs` (→ lib-core, with its own `turbo.json`). Tasks
  `build` (`^build`, `outputs`, `env`), `lint` (`inputs`) and `test`
  (→ `build`); `globalDependencies`.
- `fixtures/options`: `packages/app` → `packages/mid` → `packages/lib`, where
  `mid` has no `bundle` and only `lib` has `gen`. Tasks `gen` (`cache: false`),
  `typecheck` (`$TURBO_DEFAULT$` with a negation, `dependsOn: ["lib#gen"]`),
  `bundle` (negated output, `passThroughEnv`), `check` (fails while a `FAIL`
  file exists); `globalEnv`.
- `fixtures/npm`: an npm workspace (`"workspaces"` in the root
  `package.json`, `package-lock.json` v3) with `packages/core`,
  `packages/ui` (→ core) and `apps/site` (→ ui, plus `is-number`); package
  names `npm-core`, `npm-ui`, `npm-site`. Tasks `build`, `lint`, `test` as in
  `basic`, without env.
- `fixtures/frameworks`: `apps/next-app` (→ `next`), `apps/vite-app`
  (dev → `vite`), `apps/alias-app` (→ the next stub as `web-framework`) and
  `packages/plain`. `next` and `vite` are empty stub packages in `stubs/`,
  referenced with `file:` so the lockfile was generated offline
  (`pnpm install --lockfile-only --offline`); turbo infers frameworks from the
  declared dependency names. `globalEnv: ["!VITE_SECRET_*"]`.

Scripts are tiny Node programs in each fixture's `tools/`. `node_modules` is
never installed: turbo only needs `package.json` files and the lockfile.

Rules for new fixtures:

- Every script must call `logExecution()` from `tools/exec-log.mjs` (or append
  `pkg#task` to `<repo>/.parity-exec.log` itself), or the consistency check
  fails.
- Outputs must be git-ignored, and `.gitignore` must list `.turbo/`, `.systo/`
  and `.parity-exec.log`.
- Root `package.json` needs `"packageManager"` (turbo 2 requires it).
- Commit a lockfile; generate it with `pnpm install --lockfile-only` (or
  `npm install --package-lock-only --ignore-scripts` for npm).
- `node_modules`, `.turbo`, `.systo`, `dist` and `out` in a fixture directory
  are never copied.

## How systo plugs in

`--runner systo` runs the binary from `--systo-bin`, `$SYSTO_BIN`, or `systo` on
`PATH`. The adapter is `lib/runners/systo.ts`. systo has to provide:

1. `systo --version` exits 0.
2. `systo run <args> --cache-dir=<dir> --summarize` runs the tasks, exits with
   the run's exit code, and writes exactly one JSON file into
   `<repo>/.systo/runs/`.
3. `systo run <args> --cache-dir=<dir> --dry=json` runs nothing and prints one
   JSON document to stdout.
4. Both JSON documents contain at least:

   ```json
   {
     "tasks": [
       {
         "taskId": "web#build",
         "cache": { "status": "HIT" },
         "failed": false,
         "dependencies": ["lib-ui#build"],
         "inputs": ["package.json", "src/index.ts"]
       }
     ]
   }
   ```

   `cache.status` is `HIT` or `MISS` (a plain `"hit"`/`"miss"` string is also
   accepted). `failed` is true when the task's command exited non-zero
   (always false in `--dry=json`). `dependencies` are the task's direct
   dependencies as `pkg#task`, including no-op tasks of packages without the
   script. `inputs` are the hashed files relative to the package directory,
   either a list or an object keyed by path. Tasks of packages without the
   script are omitted or marked `"script": false`; tasks that never started
   because a dependency failed are omitted. Extra fields are ignored.
5. Child processes get a filtered environment like turbo's strict mode, and
   `.systo/` is ignored when hashing (the fixtures git-ignore it).

The design doc says systo's `--dry=json` and `--summarize` use systo's own
documented format. If that format ends up shaped differently, only
`toTaskResults` in `lib/runners/systo.ts` changes; the scenarios and baselines
stay as they are.

While systo is incomplete, `--no-inputs` and `--no-artifacts` narrow the
comparison, and a subset of scenarios can be named on the command line. Cache
hit/miss, the task set and the exec-log consistency check are always on.

`test/fake-systo.mjs` is a reference implementation of this contract (it wraps
turbo); `test/selftest.ts` uses it, and `test/fake-systo-wrong-hit.mjs`, to
prove that a wrong cache hit fails both `--compare` and `--baseline`.

## Expected failures (CI)

`expected-failures.json` lists the scenarios systo still fails, each with the
reason and the ticket that fixes it. With `--expected-failures <file>` a run
exits 0 only if **exactly** the listed scenarios (of those that ran) fail:

- an unlisted scenario fails → exit 1 (a regression, or a new scenario that
  needs fixing or listing);
- a listed scenario passes → exit 1 with "now passes: remove it from the
  expected-failures list", so the list shrinks as systo grows;
- a listed name that is not a scenario → exit 2.

`node parity/check-shrink.ts <base-ref>` fails if the list names a scenario
that existed in `<base-ref>` but was not listed there: the list may only
shrink. A scenario added since `<base-ref>` may be listed. CI runs it against
the PR base (or the previous `main` commit on push).

## Local check (source of truth while GitHub Actions are off)

```sh
sh scripts/check-local.sh            # this Mac: blood check/test/lint, build systo, harness
sh scripts/check-linux.sh            # the same inside the Kiri machine systo-linux
sh scripts/check-local.sh --quick    # skip the turbo --repeat 2 run and the self-test
```

`check-local.sh` builds systo (`blood build systo.main -o out/systo`), runs the
harness unit tests, turbo against its baselines (`--repeat 2`), the self-test,
systo with `--baseline` and with `--compare turbo,systo` (both with
`--expected-failures`), `check-shrink.ts` against the merge-base with
`origin/integration/v1`, and the installer tests (`test/install.test.sh`,
`npm/test`). Steps run one at a time under `nice -n 19`; the summary names
failed steps and the exit code is 1 if any failed.

`check-linux.sh` starts `systo-linux` (Ubuntu 24.04 arm64) if it is stopped
and stops it again afterwards, clones the committed HEAD into
`/home/systo/systo-check` inside the machine and runs `check-local.sh` there with
`HOME=/home/systo` and Node/pnpm/Blood from `/home/systo`. The machine mounts
`/Users`; it never builds in the shared checkout or writes Mac dotfiles.
Uncommitted changes are not part of the Linux check.

`.github/workflows/ci.yml` runs the same parity steps on macOS and Linux, for
when Actions are available again.

## Known gaps

- One npm fixture; no yarn or bun fixtures (not in v1 scope).
- Not covered yet: `persistent` tasks and `systo dev`, `globalPassThroughEnv`
  (systo's unit tests cover it), root (`//#task`) tasks, `--cache=local:r`, `--concurrency`, dependency
  cycles (error parity), unsupported-config errors, `outputLogs` and replayed
  log output (the harness compares artifacts, not logs).
- Baselines were recorded on macOS arm64. They are not expected to depend on
  the platform, but that has not been checked on Linux yet.
- Scenarios run one after another; the whole suite is about 20 s now, so
  parallel runs aren't needed yet.
- Wall-clock-sensitive cases (a file edited within the same second as the
  previous run) are not exercised; turbo hashes content, so they should not
  matter, but systo's mtime shortcuts, if any, need such a scenario.

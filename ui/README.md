# systo Compare app (`checkui`)

A one-screen native Blood app that answers: **"How fast would systo be on my repo?"**
Colors follow the blood-theme dark palette (MIT, https://github.com/orls0xF/blood-theme; adapted from blood-lang.org, MIT), mapped in `palette.blood`; product direction is in `PRODUCT.md`.
It compares systo against Turborepo on any monorepo: a local folder or a git URL
(shallow-cloned into the temp folder). Dry-run only; repository scripts never run
without explicit confirmation.

## Build and run

```sh
cd ui
blood check && blood test --all-reaching && blood lint
blood build checkui.main -o out/ui
./out/ui
```

The app entry point is `checkui.main`. The macOS bundle
(`scripts/build-macos-app.sh`) builds that same entry as
`Contents/MacOS/systo-compare` with `systo` next to it.

Fonts live in `ui/fonts/` (IBM Plex Mono Regular/Medium/Bold and Anton, SIL OFL 1.1).
At startup the app registers them from `../Resources/fonts` next to the executable (inside
the .app), else `../fonts` (dev `ui/out/`), else `ui/fonts` under the repo root or cwd; when
the files are missing it falls back to system mono.

Requires Blood 0.0.25 and the toolchain for the target platform:

| Platform | Needs |
|---|---|
| macOS (verified here) | Xcode Command Line Tools 16.3+ |
| Linux (unverified here) | Clang 19+, Vulkan driver, `wgpu-native` v29 and the Wayland/XCB/xkbcommon/FreeType/HarfBuzz/Fontconfig dev packages — see `pkg/ui/README.md` in the Blood repo |
| Windows (unverified here; experimental in `pkg/ui`) | Win32, Direct3D 12, DirectWrite toolchain — see Blood's `docs/windows-bootstrap.md` |

Windows: experimental — not covered by CI parity runs; please report issues.

On Windows the build produces `out\ui.exe`; the UI starts `turbo.cmd` / `systo.exe` through
`cmd.exe` when needed and uses `%TEMP%` for its scratch folders.

### Browser (future)

`compare_model.blood` (parsing, diffing, summary text) and the `draw` / `on` functions contain
no process code. The process plumbing lives in `compare_runner.blood`. A later `ui.web`
surface can reuse the model and views with a server-side runner.

## Using the app

One 880×620 window, Blood site look: #0a0a0a ground, full-width hairlines, no rounded cards
(radius ≤ 2), a 760 pt left-aligned column, IBM Plex Mono with an Anton "SYSTO" wordmark,
tabular numbers. The product name comes from one constant, `APP_NAME` in `compare_model.blood`.

- **Empty** — a left-aligned band under the wordmark: **Choose folder…** opens the native folder
  picker; below it "or paste a folder (⌘V) or a Git URL" with a single-line field. **Clone**
  appears only when the text looks like a URL. ⌘V with a folder copied in Finder opens that
  folder. The band explains the job in one sentence and never shows errors.
- **Repo chosen** — repo name, shortened path, package count, **Show in Finder** and
  **Change…**; a task picker from `turbo.json` (default `build`, else the first task); one
  primary **Compare**. Without Turbo, the button area becomes a sand notice: "Turborepo is
  needed for the comparison.", the `npm i -g turbo` command with **Copy**, and **Check again**.
  A missing engine binary (dev builds only) is a quiet footer note, never a red error.
- **Running** — the primary slot becomes **Stop**; two calm rows show Turborepo and systo
  planning, each resolving with its own time.
- **Result** — hero verdict (`2.6× faster`, `1.1× slower`, or `about the same` within ±5%),
  two bars to scale with tabular times, and either green ✓ checks ("Same 13 tasks · same
  dependencies · same inputs") or a mismatch sentence with **See differences**. Actions:
  **Compare again**, **Copy result** (one-line summary), **Details ›**.
- **Details** — diff text, both raw dry-run outputs, and **Run for real…**; raw output lives
  here only. **Errors** (clone failed, not a Turborepo folder, dry run failed) show one human
  sentence, the next action, and raw output only under Details.
- **Footer** — quiet `Turborepo 2.11.17 · systo 0.1.0-beta.1` for whatever is found.

The last local folder is remembered in `<temp>/systo-compare/last-path.txt` and reopened on
next start only if it still exists; a stale path is ignored. Opening a repo never runs it.

### Repos without a task runner

When the chosen folder is a JS workspace (pnpm/npm/yarn/bun) without `turbo.json`,
`turbo.jsonc` or `systo.toml`, the screen shows the repo header, "No task runner found. systo can
set one up for this repo.", the detected baseline build command (root package.json
script, else `<pm> -r run <task>` for pnpm/yarn/bun or `npm run <task> --workspaces
--if-present`), and **Measure**. Missing `node_modules` shows "Install dependencies
first: <pm> install" with **Copy**; installs are never run. **Measure** opens a
consent panel listing the three runs (today’s build, systo first run, systo cached
run) with build outputs written in the repo like any normal build and config/cache
in a temp folder. After consent the worker runs: snapshot before → today’s build →
snapshot after → `systo init --print --before --after` → temp config →
`systo run <task> --config <temp> --cache-dir <temp>` cold and then warm. If the
root script is a filtered recursive run, `systo init --print-scope` supplies its
filters, both systo runs use them, and the result says "same packages as your
build (N)". With wireit, baseline and systo runs use `WIREIT_CACHE=none` and the
result says "wireit cache off for a fair comparison"; without that proof a cold
run over 1.5× faster than today's build is labelled "may include work skipped
by another cache". A failed
baseline stops the sequence and shows the error plus Details. Stop aborts the
process group. The result shows today/systo/cached times, three bars, an honest
verdict and **Save config** (writes `turbo.json` only after a confirm sheet, never
overwrites), **Copy config**, **Details** and **Measure again**.

### Demo states and screenshots

```sh
./out/ui --demo <state> --headless-render out.png --frames 30
```

`<state>` is one of `empty`, `repo`, `turbo-missing`, `running`, `result-faster`,
`result-public`, `result-slower`, `mismatch`, `error`, `no-runner`, `no-deps`, `measuring`,
`measure-result`, `measure-failed`, `save-config-confirm`, `repo-public`, `measuring-public`,
`measure-public` (react-router real build numbers); seeded data only, no binary
lookup and no process. `result-faster-mid`, `result-details`, `consent`,
`measure-consent` and `measure-details` are extra screenshot states.

### Motion

All timing lives in `anim.blood` and uses pkg/ui `motion` springs and tokens. Buttons are
uppercase "stamps" (2 px radius, red fill, #0a0a0a text), secondary actions are outlined or
plain text, and task pickers are plain uppercase tabs with an accent underline:

- state changes fade the outgoing content, fade in the incoming content and rise it 8 pt
  (220 ms, ease-out, interruptible through pkg/ui tracks);
- buttons and tabs give color-only feedback (150–180 ms, no press scale), like the site;
- running rows draw a thin indeterminate line that slides linearly; a finished row fades its
  time in over 180 ms;
- the result counts the hero from 1.0× to the final multiple (600 ms), grows both bars from
  0.02 with a 60 ms stagger (400 ms, no bounce) and fades the ✓ items in 40 ms apart;
- Details and notices fade in (200 ms / 180 ms + 4 pt rise); copy buttons only change their
  label to "Copied" for 1.5 s.

Reduced motion (macOS Reduce Motion, or `SYSTO_REDUCE_MOTION=1`) keeps opacity fades at
120 ms and drops every rise, count-up, bar growth and press scale; the running line becomes
static "Planning…" text and results show final numbers immediately. Typing, paste, focus
rings, shortcuts, output scrolling and window resize are never animated.

### Run for real

**Run for real** is inside Details and never starts directly. It first shows a warning
panel for the open repository and task with the exact commands:

> This runs the repository's own build scripts on your machine with your user
> permissions. Only continue for repositories you trust.

Nothing runs until **Run anyway** is pressed (**Cancel** drops it). It then runs
`turbo run <task>` then `systo run <task>` (sequentially, each with its own temp cache
dir), streams both outputs live under Details and shows exit codes and wall time.
The repo's dependencies must already be installed; tasks may write build output into the repo.
**Stop** kills the running process group. Consent is per repository path + task: changing
the repo or the task, opening another repo, cloning, or cancelling resets it; there is no
auto-run on startup, when reopening the last path, or after a clone.

### Binaries

- **systo**: next to the running UI executable first (same directory as argv[0], e.g.
  `Contents/MacOS/systo` inside the macOS bundle, so the app works moved anywhere), then
  `$SYSTO_BIN`, then `<repo>/out/systo` (+ `.exe` on Windows). Build the dev binary with
  `blood build systo.main -o out/systo` from the repo root.
- **Turbo**: `$TURBO_BIN`, then `turbo` on `PATH` if `turbo --version` reports 2.x, then
  the dev parity path `<repo>/parity/node_modules/.bin/turbo`. The compared repo's own
  `node_modules/.bin/turbo` is foreign code: it is never used automatically. When no other
  turbo exists the button area shows the sand notice "Turborepo is needed for the
  comparison." with `npm i -g turbo`, **Copy** and **Check again**, and offers **Use this
  repository's own turbo (runs code from the repository)** when the repo has one; only
  pressing that opts in for the open repo, and the opt-in resets when another repo is
  opened. No `npx` or downloads are used.

All clone/cache scratch files go under the platform temp dir (`$TMPDIR` / `%TEMP%` / `%TMP%`,
falling back to `/tmp` on unix or `.` on Windows).

### What Compare runs (audit)

- **Open folder** and the last-path reopen only read `turbo.json`/`turbo.jsonc` (both present is
  an error, as in Turborepo), `package.json` and `pnpm-workspace.yaml`; no process is started.
- **Clone** runs `git clone --depth 1 --no-recurse-submodules` with
  `-c core.hooksPath=/dev/null -c protocol.file.allow=never -c core.fsmonitor=false
  -c filter.lfs.process= -c filter.lfs.smudge= -c filter.lfs.clean=
  -c filter.lfs.required=false -c submodule.recurse=false` and `GIT_TERMINAL_PROMPT=0`.
  Submodules are not fetched, git hooks are disabled, LFS/filter drivers and fsmonitor cannot
  run, and the file protocol is refused. The clone only opens the repo (and dry-run compares
  it); it never starts a real run.
- **Binary lookup** runs the user's `turbo --version` on `PATH` when no `TURBO_BIN` exists;
  that is the user's own turbo binary, not repo code.
- **Compare (dry run)** runs `turbo run <task> --dry=json` and
  `systo run <task> --dry=json --cache-dir=<temp>`. Neither executes repository scripts: systo's
  dry mode returns before its executor (only config, lockfiles, files and the git index are
  read, hashed and planned), and turbo's dry mode only builds the task graph (it may ask the
  package manager it detects for its version, e.g. `pnpm --version`, which is not repo code).
  The parity harness also fails a dry scenario if anything executed.
- **The compared repo's own turbo**, if the user opts in, runs with the same dry-run
  arguments; the opt-in is explicit and per repo.
- **Run for real** is the only path that runs repository scripts: `turbo run <task>` and
  `systo run <task>` execute the repo's own build scripts. It is gated in `compare.blood`
  (`request_real` → `start_real` + `take_consent`) and the UI cannot start it without a
  matching repo+task confirmation; `compare_tests.blood` proves refusal without consent,
  reset on repo/task change, and that clone completion never starts a run.

## Tests

```sh
blood test --all-reaching   # model tests: dry JSON parsing, diffing, summary text, verdict wording, URL detection, lookup order, consent, last-path isolation, animation timing/state, palette contrast, draw smoke
```

Internal repository checks are not part of the app; run `sh scripts/check-local.sh` from the
repo root instead.

Verified on macOS: check/lint/tests clean, the app builds via `checkui.main`, and the built
bundle resolves `systo` from its own executable directory when moved outside the repo.
Linux and Windows builds/behaviour are not verified here.

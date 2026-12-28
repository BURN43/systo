# clot Compare app (`checkui`)

A one-screen native Blood app that answers: **"How fast would clot be on my repo?"**
It compares clot against Turborepo on any monorepo: a local folder or a git URL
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
`Contents/MacOS/clot-compare` with `clot` next to it.

Requires Blood 0.0.25 and the toolchain for the target platform:

| Platform | Needs |
|---|---|
| macOS (verified here) | Xcode Command Line Tools 16.3+ |
| Linux (unverified here) | Clang 19+, Vulkan driver, `wgpu-native` v29 and the Wayland/XCB/xkbcommon/FreeType/HarfBuzz/Fontconfig dev packages — see `pkg/ui/README.md` in the Blood repo |
| Windows (unverified here; experimental in `pkg/ui`) | Win32, Direct3D 12, DirectWrite toolchain — see Blood's `docs/windows-bootstrap.md` |

Windows: experimental — not covered by CI parity runs; please report issues.

On Windows the build produces `out\ui.exe`; the UI starts `turbo.cmd` / `clot.exe` through
`cmd.exe` when needed and uses `%TEMP%` for its scratch folders.

### Browser (future)

`compare_model.blood` (parsing, diffing, summary text) and the `draw` / `on` functions contain
no process code. The process plumbing lives in `compare_runner.blood`. A later `ui.web`
surface can reuse the model and views with a server-side runner.

## Using the app

One screen, Blood look: the title **clot**, the subtitle "Compare clot with Turborepo on
your repo", one input (local folder path or git URL), one primary button **Compare**, a
small secondary **task** field (default `build`) and **Stop**.

1. Paste a **local folder path** or a **git URL** and press **Compare**.
   - A local folder is opened directly and dry-run compared.
   - A git URL is shallow-cloned into the temp folder, opened and then dry-run compared
     automatically. The clone never starts a real run.
   - The last local path is remembered in `<temp>/clot-compare/last-path.txt` and reopened
     on next start (never compared or run automatically).
2. The calm result says how faster/slower clot was, e.g.
   `clot 800ms · Turborepo 2.1s · 2.6× faster`, and one check line:
   `Same 13 tasks ✓ · dependencies ✓ · inputs ✓` (or what differs).
3. **Details** is collapsed by default and holds everything else: repo info, the full
   diff text with differing task ids, both raw dry-run outputs, and **Run for real**.
   Raw and differing values are never shown in the calm summary.

### Run for real

**Run for real** is inside Details and never starts directly. It first shows a warning
panel for the open repository and task with the exact commands:

> This runs the repository's own build scripts on your machine with your user
> permissions. Only continue for repositories you trust.

Nothing runs until **Run anyway** is pressed (**Cancel** drops it). It then runs
`turbo run <task>` then `clot run <task>` (sequentially, each with its own temp cache
dir), streams both outputs live under Details and shows exit codes and wall time.
The repo's dependencies must already be installed; tasks may write build output into the repo.
**Stop** kills the running process group. Consent is per repository path + task: changing
the repo or the task, opening another repo, cloning, or cancelling resets it; there is no
auto-run on startup, when reopening the last path, or after a clone.

### Binaries

- **clot**: next to the running UI executable first (same directory as argv[0], e.g.
  `Contents/MacOS/clot` inside the macOS bundle, so the app works moved anywhere), then
  `$CLOT_BIN`, then `<repo>/out/clot` (+ `.exe` on Windows). Build the dev binary with
  `blood build clot.main -o out/clot` from the repo root.
- **Turbo**: `$TURBO_BIN`, then `turbo` on `PATH` if `turbo --version` reports 2.x, then
  the dev parity path `<repo>/parity/node_modules/.bin/turbo`. The compared repo's own
  `node_modules/.bin/turbo` is foreign code: it is never used automatically. When no other
  turbo exists the app shows `Turborepo not found. Install it with \`npm i -g turbo\`,
  then press Compare again.` and offers **Use this repository's own turbo (runs code from
  the repository)**; only pressing that opts in for the open repo, and the opt-in resets
  when another repo is opened. No `npx` or downloads are used.

All clone/cache scratch files go under the platform temp dir (`$TMPDIR` / `%TEMP%` / `%TMP%`,
falling back to `/tmp` on unix or `.` on Windows).

### What Compare runs (audit)

- **Open folder** and the last-path reopen only read `turbo.json`, `package.json` and
  `pnpm-workspace.yaml`; no process is started.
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
  `clot run <task> --dry=json --cache-dir=<temp>`. Neither executes repository scripts: clot's
  dry mode returns before its executor (only config, lockfiles, files and the git index are
  read, hashed and planned), and turbo's dry mode only builds the task graph (it may ask the
  package manager it detects for its version, e.g. `pnpm --version`, which is not repo code).
  The parity harness also fails a dry scenario if anything executed.
- **The compared repo's own turbo**, if the user opts in, runs with the same dry-run
  arguments; the opt-in is explicit and per repo.
- **Run for real** is the only path that runs repository scripts: `turbo run <task>` and
  `clot run <task>` execute the repo's own build scripts. It is gated in `compare.blood`
  (`request_real` → `start_real` + `take_consent`) and the UI cannot start it without a
  matching repo+task confirmation; `compare_tests.blood` proves refusal without consent,
  reset on repo/task change, and that clone completion never starts a run.

## Tests

```sh
blood test --all-reaching   # model tests: dry JSON parsing, diffing, summary text, lookup order, consent, draw smoke
```

Internal repository checks are not part of the app; run `sh scripts/check-local.sh` from the
repo root instead.

Verified on macOS: check/lint/tests clean, the app builds via `checkui.main`, and the built
bundle resolves `clot` from its own executable directory when moved outside the repo.
Linux and Windows builds/behaviour are not verified here.

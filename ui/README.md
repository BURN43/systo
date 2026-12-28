# clot desktop UI (`checkui`)

Native Blood UI with two screens:

- **Checks** — runs the nine clot self-checks (type check, tests, lint, build, process
  tests, dev server test, harness self-test, parity) one or all at once; headless mode still
  writes `ui/reports/last-run.json` + `.html`.
- **Compare** — compares clot against Turborepo 2.11.17 on any monorepo: a local folder or a
  git URL (shallow-cloned into the temp folder).

## Build and run

```sh
cd ui
blood check && blood test --all-reaching && blood lint
blood build checkui.main -o out/ui
./out/ui
```

Requires Blood 0.0.25 and the toolchain for the target platform:

| Platform | Needs |
|---|---|
| macOS (verified here) | Xcode Command Line Tools 16.3+ |
| Linux (unverified here) | Clang 19+, Vulkan driver, `wgpu-native` v29 and the Wayland/XCB/xkbcommon/FreeType/HarfBuzz/Fontconfig dev packages — see `pkg/ui/README.md` in the Blood repo |
| Windows (unverified here; experimental in `pkg/ui`) | Win32, Direct3D 12, DirectWrite toolchain — see Blood's `docs/windows-bootstrap.md` |

On Windows the build produces `out\ui.exe`; the UI starts `turbo.cmd` / `clot.exe` through
`cmd.exe` when needed and uses `%TEMP%` for its scratch folders.

### Browser (future)

`compare_model.blood` (parsing, diffing, summary text) and the `draw` / `on` functions contain
no process code. The process plumbing lives in `compare_runner.blood`. A later `ui.web`
surface can reuse the model and views with a server-side runner.

## Using Compare

1. Paste a **local folder path** and press **Open folder**, or paste a **git URL** and press
   **Clone**. Opening checks for `turbo.json` and a workspace (`package.json` `workspaces` or
   `pnpm-workspace.yaml`) and shows the repo name, packages and configured tasks. The last
   local path is remembered in `<temp>/clot-compare/last-path.txt` and reopened on next start.
   `ui.desktop` has no folder picker, so the path is a text field.
2. Pick a **task** (default `build`; editable, known tasks from `turbo.json` appear as chips).
3. **Compare (dry run)** runs `turbo run <task> --dry=json` and
   `clot run <task> --dry=json --cache-dir=<temp>` in the repo and shows wall time, task
   counts, and whether task sets, dependencies and inputs match (with counts and up to three
   differing task ids). Nothing is executed and the repo is not written to.
4. **Run for real** runs `turbo run <task>` then `clot run <task>` (sequentially, each with its
   own temp cache dir), streams both outputs live and shows exit codes and wall time. The
   repo's dependencies must already be installed; tasks may write build output into the repo.
   **Stop** kills the running process group.

### Binaries

- Turbo: `$TURBO_BIN`, else `<repo>/parity/node_modules/.bin/turbo` (`turbo.cmd` on Windows),
  else `turbo` on `PATH` if `turbo --version` reports 2.x. Otherwise the UI shows
  `cd parity && pnpm install`.
- clot: `$CLOT_BIN`, else `<repo>/out/clot` (+ `.exe` on Windows). Build it with
  `blood build clot.main -o out/clot` from the repo root.

All clone/cache scratch files go under the platform temp dir (`$TMPDIR` / `%TEMP%` / `%TMP%`,
falling back to `/tmp` on unix or `.` on Windows).

## Tests

```sh
blood test --all-reaching   # model tests: dry JSON parsing, diffing, summary text, draw smoke
```

Verified on macOS: check/lint/tests clean, `out/ui` starts, and a dry-run comparison through the
worker against a temp copy of a Turborepo fixture matched 13/13 tasks with equal dependencies
and inputs. Linux and Windows builds/behaviour are not verified here.

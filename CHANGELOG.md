# Changelog

All notable changes to systo are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/). Versions before 0.1.0 are
pre-release.

## 0.1.0-beta.2 (unreleased)

### Added

- **Blood workspace support.** With `workspace.blood` present, systo reads each
  member's `package.blood` `deps` / `test_deps` (workspace and `.Path` deps) into
  the graph so `^build` / `^test` order members and a dependency change invalidates
  dependents. Default tasks are `test` per member over only that member's test
  files, `build` for native `main()` entries, `check` (`blood check`) and `lint`
  (`blood lint`) once at the workspace root; there is no default `verify` because
  Blood has no per-package verify command.
- **`blood pkg fetch` before Blood tasks.** If a root `package.lock` exists and a
  Blood task will actually run (not a cache hit), systo runs `blood pkg fetch` once
  per run and reports failures cleanly.
- **Blood tools in `docs/blood.md`:** one-command usage, caching, measurements and
  limits, linked from the README and docs index.
- **Blood first-run help.** `systo init` in a Blood workspace exits 0 with a
  short message listing the built-in tasks and how to override them in
  `systo.toml`; `--print` prints the effective tasks. `systo --help` has a
  compact Blood workspaces section. [docs/blood.md](docs/blood.md) covers
  prerequisites, a 30-second quick start, a GitHub Actions cache example,
  `.gitignore` (`.systo/`) and a cheat sheet.
- **Single-package Blood repos.** A root `package.blood` without
  `workspace.blood` is treated as a one-member workspace with the default
  `test`, `check`, `lint` and `build` (where valid) tasks.

### Fixed

- **Unknown task errors.** Messages name the real config source (`turbo.json`,
  `turbo.jsonc`, `systo.toml`, `workspace.blood` built-ins), list available
  tasks and suggest the closest task within edit distance 2 (for example `tset`
  → `test`).
- **Missing `blood` preflight.** If a Blood task would run (cache miss) and
  `blood` is not on `PATH`, systo fails with one clear line before
  `blood pkg fetch`; cache hits still work without Blood.
- **Blood `packageManager`.** `--dry=json` reports `"packageManager": "blood"`
  for Blood-only workspaces instead of `"npm"`. The "not a git repository"
  warning is printed once per run.
- **Version and install docs.** Main builds report `0.1.0-beta.2`. Install docs
  no longer say no release exists: `v0.1.0-beta.1` and `BURN43/homebrew-tap`
  exist; npm is marked coming soon and its install commands are removed until
  published.

- **Blood cache inputs.** Root `workspace.blood`, `package.blood`, `package.lock`,
  `.blood-version` and `blood-lint.json` are hashed globally; member `package.lock`,
  `.blood-version`, `blood-lint.json` and `systo.toml` are always inputs. Declared
  outputs (including `out/<name>` and other Blood tasks' outputs) are excluded from
  default inputs even when `inputs` is unset, so a second build is a cache hit and a
  build no longer invalidates tests.
- **Parallel Blood tasks.** Each Blood task gets its own `--slot`, avoiding
  `source was superseded by a newer owner` on cold parallel builds. Non-native
  wasm/cdylib entries are omitted from default `build` with a clear stderr note
  instead of failing with a program-entry error.
- **Blood environment.** Default Blood tasks pass `BLOOD_*` through and hash its
  values, so `BLOOD_TOOLCHAIN` and cache/package overrides reach Blood and changing
  them misses the cache.
- **`package.blood` field parsing.** `name`, `entry`, `deps` and `test_deps` are
  read only from the top-level `Package { ... }` block, skipping comments,
  strings and nested blocks; `workspace.blood` members come from the `Workspace`
  block. A doc comment or `Dep` before `Package` no longer renames a member or
  causes a collision (for example `git` with `walk`).
- **Root Blood member inputs.** The root member `.` leaves files under nested
  workspace members (transitively) and their outputs out of default inputs;
  dependency edges still invalidate it when it depends on a member. BloodUI's
  one-file change now re-runs only the edited member (4.43 s → 461 ms;
  `check lint test` 4.59 s → 643 ms).
- **CI parity timeout.** Raised the parity job's `timeout-minutes` to 45 so the
  macOS parity run is not cancelled at 15 minutes.

## 0.1.0-beta.1 — 2026-12-29

First public beta. Previously named clot, then hemo (pre-release).

### Changed

- **Cached runs skip restoring outputs that already match.** On a cache hit,
  output files whose size, mode and BLAKE3 content equal the cached manifest
  are left untouched; only missing, different or mode-changed files are
  written. A per-task stat state file (`<hash>.stat`) lets a hit skip hashing
  files whose size, timestamps, inode, device and mode did not change (with a
  git-style racy-timestamp check). Entries stored before per-file hashes
  existed fall back to a full restore.

### Added


- **Root app tasks in `systo init`.** Workspaces whose main app is the root
  package (e.g. Shopify apps with `extensions/*`) now get `"//#<task>"`
  entries with the generic dependencies and root framework/observed outputs;
  recursive root scripts (`pnpm -r build`, `turbo …`, …) are skipped with a
  note. `init` self-checks that every selected root script is covered.
- **Single-package repositories** (one `package.json`, no workspaces) like
  Turborepo 2.11.17: bare task ids (`build`), ignored `^` dependencies,
  `--filter=./` / `--filter=//`, and `--single-package` for monorepos.
  `systo init` supports them too (tasks without `^build`, framework or
  observed root outputs). Parity scenarios cover dry-run equality and cache
  hit/miss with output restore.


- **Turborepo v1 drop-in.** Reads `turbo.json` (Turborepo 2.11.17 keys,
  package `turbo.json` with `extends`, workspaces, lockfile-aware hashing,
  environment modes and framework inference) and runs the same task graph
  with the same cache hits and misses in the parity suite.
- **v2 configuration.** `systo.toml` for any language (shell commands, explicit
  packages, dependencies and per-package overrides) and native Blood
  workspaces (`workspace.blood`, `package.blood`) with default `build` and
  `test` tasks and no config file.
- **Local cache with limits and zstd.** Content-addressed local cache,
  `cacheMaxSize` / `--cache-dir` support, LRU pruning, and optional zstd
  compression (`--cache-compression=zstd`).
- **Watch mode** for v1 (`turbo.json`) repos: re-runs affected tasks when
  inputs change.
- **Git-range filters** in `--filter`, such as `[main...HEAD]`, alongside
  names, globs, directories and dependency selectors.
- **Tracing with `-vv`** to inspect config, hashing and cache decisions.
- **macOS Compare app (beta).** A native DMG that compares systo with
  Turborepo on a monorepo.
- **Windows:** use WSL 2 with the Linux binary. Native Windows support is experimental through Blood (no prebuilt binary yet).
- **systo Compare** app ships for macOS arm64 only in this beta; Linux and Windows are planned.

- **`systo init`** suggests a Turborepo-compatible `turbo.json` for pnpm, npm,
  yarn and bun workspaces that have no task runner yet (`--print`, `--out`,
  `--task`), with framework-inferred `build` outputs and package overrides.
  `--snapshot` records cheap package-tree fingerprints and `--observe` /
  `--before`/`--after` infer `build` outputs from a baseline build that ran
  outside systo.
- **`--config FILE`** (and `SYSTO_CONFIG`) for `systo run`, `--dry` and
  `--dry=json`: load the root config from another file while keeping the repo
  root; the file is hashed like `turbo.json`.

### Fixed

- **Inputs edited while a task runs are not stored under the old hash.** After a
  successful task, systo re-hashes its inputs; if they changed, the entry is
  skipped with a one-line stderr note (`#14835`, `#10111`).
- **Literal `[id]`-style paths in inputs and outputs are selected literally.**
  An existing path such as `src/[id]/page.js` is hashed/restored instead of
  being read as a glob character class (`#14843`).
- **Local `file:`/`link:` dependencies outside the workspace are hashed.** Their
  file trees feed the package hash; trees over 128 MB fail with an explicit
  error instead of being skipped (`#14844`).
- **Restores write through a temp file and atomic rename.** A killed restore no
  longer leaves a partial output file (`#14837`).
- **`systo init` refuses ambiguous workspaces with a path and a fix.** A
  nameless fixture `package.json` (vite's `packages/**/__tests__/**`) or a
  duplicate fixture name now fails with one line naming the offending path and
  suggesting a workspace exclusion (e.g. `!**/__tests__/**` in
  `pnpm-workspace.yaml`) or a rename, instead of a bare "package has no name".
  pnpm negations stay exact: excluding a directory does not exclude children
  inside it (matching pnpm/vite's lockfile).
- **`systo init` orders package tasks after a custom root orchestrator.**
  When the root script for a task is not a recursive runner and packages also
  define that task (vuejs/core's `node scripts/build.js`), the generated
  config makes every package `<task>` depend on `//#<task>` (turbo syntax
  `"dependsOn": ["^build", "//#build"]`), drops the root task's own
  dependencies to avoid a cycle, and prints a stderr note. Parity scenario
  `root-first-build`.
- **`turbo.jsonc` is supported by the v1 loader.** Comments and trailing
  commas work like Turborepo 2.11.17; having both `turbo.json` and
  `turbo.jsonc` is refused with turbo's message; `systo init` treats
  `turbo.jsonc` as already configured. Parity scenario `jsonc-config`.
- **pnpm `workspace:@scope/name@version` keeps its graph edge (stricter than
  turbo).** pnpm links that specifier, so systo resolves it; Turborepo 2.11.17
  drops the edge. Prisma therefore has 3 extra correct edges vs turbo. Parity
  scenario `workspace-protocol` is an expected DIFF.
- **Global hash is stricter than Turborepo's root internal dependency
  folding.** Workspace packages reached from the root (all dependency kinds,
  including peers) are hashed with their package prefix, so shadowed relative
  paths still invalidate; nuxt intentionally rebuilds 76 tasks where turbo
  rebuilds 1 because of its path-collision bug. Parity scenario `root-shadow`
  is an expected DIFF.
- **`systo init` package overrides keep the generic task definition.** A
  `pkg#build` entry replaces `build` in Turborepo, so emitted overrides now
  repeat `dependsOn` (and any other generic fields); previously they dropped
  `^build`, letting a dependency change produce a wrong cache hit. `init`
  verifies the generated config's dependencies against the no-override graph
  and refuses to write it on mismatch.

- **`systo init --snapshot` now sees gitignored build outputs** (`.next`,
  `dist`, …), so `--observe` learns real `build` outputs instead of emitting
  none. When a package with a build script has no observed outputs, framework
  inference is used and a warning is printed; an unknown framework gets a loud
  warning that cache hits will not restore files.

### Platforms

- Prebuilt binaries for macOS arm64 (macOS 14.4+), Linux x86-64 and Linux
  arm64 (static musl).
- npm package `systo` and platform packages, Homebrew formula for
  `BURN43/tap`, and `install.sh`.

### Known limits

- No remote cache, by design: Blood's TLS is unaudited.
- No watch mode for `systo.toml` v2 repos yet.
- yarn and bun lockfiles are hashed whole.

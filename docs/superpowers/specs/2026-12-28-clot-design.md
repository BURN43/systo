# clot: a Turborepo-compatible task runner written in Blood

Status: approved, 2026-12-28

Name: **clot**, the command `clot`. A clot stops the bleeding: clot stops a
monorepo from bleeding minutes on work it already did. npm package:
`clot-run` (`clot` is taken). Repository: `github.com/BURN43/clot`.

Test data: public open-source monorepos only, cloned into
`~/Downloads/clot-testdata/` and treated as untrusted (read, walk, hash; no
installs or scripts run inside them unless a test explicitly needs it). The
user's own projects on this machine are not used for testing for now.

## Intent and why

Blood is a new, pre-alpha language that advertises speed, small native binaries
and incremental work ("skip what can't have changed"). The Blood ecosystem has
plenty of web frameworks and small CLI clones, but no serious developer
infrastructure tool. We want a project that developers outside the Blood
community use and talk about, so we are visible early in this ecosystem.

clot is a monorepo task runner: it runs `build`, `test`, `lint` and other
package scripts across a JavaScript/TypeScript workspace in dependency order,
in parallel, and replays results from a cache when the inputs of a task have
not changed. Version 1 reads an existing `turbo.json`, so a Turborepo user can
try it by swapping one command, without learning Blood or rewriting config.

Success means: a developer with a Turborepo monorepo runs `npx <clot> run build`,
gets the same task graph and the same cache hits and misses as Turborepo, and
sees a measurable difference in overhead, startup time or binary size that we
can publish honestly.

## Goals (version 1)

- Drop-in for the common Turborepo setup:
  - workspaces from `pnpm-workspace.yaml`, or `workspaces` in the root
    `package.json` (npm, yarn, bun)
  - root `turbo.json` with `tasks` (Turborepo 2.x format)
  - task fields: `dependsOn` (`task`, `^task`, `pkg#task`), `inputs`
    (globs, `$TURBO_DEFAULT$`, negations), `outputs` (globs, negations),
    `cache`, `env`, `passThroughEnv`, `persistent`, `outputLogs`
  - top-level `globalDependencies`, `globalEnv`, `globalPassThroughEnv`
  - package `turbo.json` with `"extends": ["//"]` overriding root tasks
- CLI: `clot run <task>... [--filter=<pattern>] [--concurrency=N] [--force]
  [--dry=json|text] [--summarize] [--output-logs=...]`, plus the Turborepo
  shorthand `clot <task>` (e.g. `clot build`, `clot dev`) for any task whose
  name isn't a clot command. `clot dev` runs persistent tasks (dev servers)
  uncached, in parallel, until Ctrl-C, then stops all child processes.
- Content-hash cache: a task is replayed from the local cache when its hash
  matches; outputs are restored and logs replayed.
- Parallel execution in dependency order with live, package-prefixed output.
- Clear errors for config we don't support yet, never silent misbehavior.
- Prebuilt binaries for macOS arm64 and Linux x86-64/arm64; an npm package
  that installs the right binary, so JS developers need no Blood toolchain.
- A public, reproducible benchmark against Turborepo (and Nx where it fits).

## Non-goals (version 1)

- The own config format for non-JS repos (Python, Go, Rust): planned for
  version 2, the design must not block it.
- Remote cache. Blood's TLS is unaudited; we don't ship network caching on it
  in v1. The Turborepo-compatible `/v8/artifacts` API is a version-2 candidate.
- `--affected`/git-based change detection, watch mode, TUI, daemon.
- Windows (Blood support is experimental there).
- Legacy Turborepo 1.x `pipeline` format: detected and rejected with a message.
- Generators (`turbo gen`), `prune`, telemetry.

## Anti-goals (failure even if it "works")

- A wrong cache hit. Replaying stale output is worse than being slow. When in
  doubt, miss.
- Publishing speedups we did not measure, or hiding cases where Turborepo wins.
- Requiring users to install Blood or learn anything about it.
- Diverging task graphs: if clot and Turborepo would run different tasks for
  the same config, that is a bug, not a feature.

## Constraints

- Blood 0.0.25, pre-alpha; the language and std will change. Pin the
  toolchain version in the repo and expect upgrade work.
- Available building blocks: `std.sys` process spawning with streamed output
  (`spawn_io`, `SpawnOptions`), `std.hash` Blake3, `std.json`, `std.sys.fs`,
  `std.tasks` for structured concurrency, packages `walk` (honours
  `.gitignore`), `tar`, `std.compress` (zstd), `yaml` (early, needed for
  `pnpm-workspace.yaml`).
- The npm name `clot` is taken (an empty package). Publish as a scoped or
  suffixed name; the binary can still be called `clot`.
- MIT licence.

## Approaches considered

- A. Turborepo-compatible only (`turbo.json`, JS/TS workspaces). Strongest
  headline and easiest benchmark; bound to Turborepo's semantics.
- B. Own language-agnostic format. Broader, but every user has to write config
  before trying it, which kills adoption.
- C. Both: read `turbo.json` when present, own format otherwise.

Chosen: C, with A first. Version 1 is A; the internal model (packages, tasks,
inputs, outputs, env, edges) is format-neutral so B's format can map onto it
in version 2.

Version 2 direction (decided 2026-12-28): a plain, language-agnostic config
file for any repo (Python, Go, Rust, mixed), plus Blood as the home language:
clot understands Blood workspaces (`workspace.blood`, `package.blood`) with no
config at all, so mixed Blood + TypeScript + other repos run under one tool.
Config written in Blood itself (like Zig's `build.zig`) was rejected for now:
it would make non-Blood developers learn Blood to use clot.

## How it works (decided parts)

1. Discover: find the repo root, package manager (by lockfile), workspace
   packages and their `package.json` names, scripts and dependencies.
2. Load config: root `turbo.json`, package `turbo.json` files, merge into one
   task definition per `package#task`.
3. Build the task graph from `dependsOn` and workspace dependencies; apply
   `--filter`. Reject cycles with the cycle printed.
4. Hash each task (Blake3) over: global hash (global dependencies' contents,
   global env values, lockfile), the task's resolved definition, the hashes
   of its input files (default: files in the package not ignored by git
   ignore rules), declared env values, and the hashes of the tasks it depends
   on.
5. Execute in topological order with bounded parallelism. A cache hit restores
   outputs and replays the log; a miss runs the package script through the
   detected package manager (`<pm> run <script>`), streams prefixed output,
   then stores outputs (tar + zstd) and the log under `.clot/cache/<hash>`.
   Persistent tasks are not cached and nothing may depend on them.
6. Report: per-task status (hit, miss, failed, skipped), timings, and with
   `--summarize` a JSON run summary.

Correctness is checked by comparing against Turborepo itself: for a set of
fixture monorepos, `turbo run ... --dry=json` and `clot run ... --dry=json`
must agree on tasks, dependencies and hit/miss behavior after edits.

## Benchmark (decided)

Public, scripted, reproducible, on real open-source monorepos of different
sizes. Metrics: no-op / fully cached run time, cold-run overhead beyond the
scripts themselves, hashing time, peak memory, binary size, install size.
Results include losses.

## Decisions after the builder check (calls made by the designer)

1. Reference version: pin the newest Turborepo 2.x release available when work
   starts, in the fixture harness and in the docs. Later releases are followed
   deliberately (one tracked upgrade at a time), not automatically.
2. Environment: match Turborepo 2. Strict env mode by default, `envMode` and
   `--env-mode` supported, child processes get a filtered environment, and
   framework env inference (e.g. `NEXT_PUBLIC_*`, `VITE_*`) is included,
   because without it hit/miss parity fails on most real repos.
3. Lockfile: v1 parses pnpm and npm lockfiles and hashes only the external
   dependencies each package uses, like Turborepo. Yarn (v1 and berry) and bun
   fall back to hashing the whole lockfile: safe (more misses), documented as
   a known difference. Parity is required for pnpm and npm in v1.
4. `--filter` in v1: package names and globs, `...pkg`, `pkg...`, `^`, `!`,
   and directory paths. Git ranges (`[main...HEAD]`) are rejected with a
   clear message (belongs with `--affected` in v2). Also `--continue` and
   `--cache=local:rw|r|` (local only).
5. Unknown config: keys that don't change what runs or what is hashed
   (`$schema`, `ui`, `daemon`, `tags`, `boundaries`, `telemetry`) are accepted
   and ignored, with a note in verbose mode. `cacheDir` is honoured. Keys or
   flags that would change the task graph, the hash or the outputs and that
   clot doesn't implement are errors naming the key.
6. `--dry=json` and `--summarize` use clot's own documented format. The test
   harness normalises clot's and Turborepo's output for comparison. Matching
   Turborepo's undocumented format is not a goal.
7. Written in Blood. When a building block falls short (`yaml`, `.gitignore`
   handling, process-group control and cleanup on Ctrl-C), we fix or write it
   in Blood inside clot and offer the fix upstream, without waiting for it. A C
   library through FFI is the last resort, only for a single, isolated piece,
   named in the README.
8. Binaries: macOS arm64 with an ad-hoc signature (npm and the install script
   set no quarantine flag, so no Developer ID needed in v1). Linux x86-64 and
   arm64 as whatever static or lowest-glibc build Blood can produce; the
   builder checks this first, and the minimum glibc is documented. Alpine/musl
   only if Blood supports it.

## Left to the builder

- Exact hash encoding and cache layout; whether to match Turborepo's hash
  values (not required) or only its hit/miss behavior (required).
- Glob semantics details, matched against Turborepo's behavior by tests.
- How file hashing is accelerated (e.g. git index, mtime cache) as long as
  the anti-goal "no wrong cache hit" holds.
- Which public monorepos the benchmark uses.
- Internal module layout of the Blood workspace.

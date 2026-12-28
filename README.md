<div align="center">

<img src="docs/images/systo-mark.svg" alt="systo" width="88">

# systo

**The build and test cache for Blood workspaces.**

Cached `blood test`, `check` and `lint` — 9 to 61 ms when nothing changed. `build` is cached too.

[![CI](https://github.com/BURN43/systo/actions/workflows/ci.yml/badge.svg)](https://github.com/BURN43/systo/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/BURN43/systo?include_prereleases)](https://github.com/BURN43/systo/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

</div>

systo reads `workspace.blood` and each member's `package.blood`, runs every
member's tasks in dependency order and in parallel, skips members whose inputs
did not change, and replays their saved logs and outputs. Zero config: `test`,
`check`, `lint` and `build` are built in.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/blood-bench-dark.svg">
  <img alt="blood test vs systo on BloodUI, blood-web and flowscope: cached and one-file-change runs, lower is better" src="docs/images/blood-bench-light.svg">
</picture>

## Try it

```sh
curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh
# or: brew install BURN43/tap/systo

cd your-blood-workspace
systo run test           # or: systo run check lint test
```

Needs Blood 0.0.25 on `PATH`; cached hits do not start Blood. macOS arm64 and
Linux (x64, arm64); Windows via WSL. This is a **beta** (0.1.0-beta.2), not on
npm.

## Numbers

Each repo measured in a fresh copy, Apple M5, Blood 0.0.25 default. The
`blood test` column is its one-file-change run (its warm run).

| Repo | `blood test` | systo, one file changed | systo, nothing changed |
|---|---:|---:|---:|
| flowscope (5 926 tests) | 43.39 s | **5.99 s** | **55.0 ms** |
| blood-web (12 members, 77 tests) | 387 ms | **217 ms** | **14.5 ms** |
| BloodUI (3 members, 186 tests) | 4.23 s | **461 ms** | **8.8 ms** |

Cold runs with no cache are about the same or slightly slower than `blood test`:
BloodUI 10.93 s vs 10.97 s and blood-web 5.53 s vs 5.64 s are level, flowscope
was 435.41 s vs 411.92 s (one cold run, noisy). systo does not make Blood
compile or test faster; it replays cached results. Full tables, ranges, losses
and the `check lint test` rows: [bench/BLOOD.md](bench/BLOOD.md).

## Why it's correct

- **Dependencies from `package.blood`.** Workspace and `.Path` dependencies
  become graph edges, so `^build` / `^test` run in order and a dependency's
  change misses its dependents.
- **Inputs that matter.** `package.lock`, `.blood-version`, `workspace.blood`,
  `blood-lint.json` and the values of `BLOOD_*` variables are hashed; changing
  one invalidates the cache.
- **Per-member test scope.** Each member's `test` runs only its own test files;
  a leaf edit re-runs that member and leaves the others cached (BloodUI
  re-ran 1 of 3 test tasks, flowscope 1 of 2).
- **Model-checked scheduler.** The scheduler is checked with Blood's `verify`,
  and a cache hit never invokes Blood.

Details and limits: [docs/blood.md](docs/blood.md).

## For coding agents

Agents rebuild and retest all day; cached runs are 9–61 ms and need no Blood.
Point yours at [docs/agents.md](docs/agents.md):

```text
Set up systo from https://github.com/BURN43/systo and read docs/agents.md. Use `systo run` for build, test and lint in this repo.
```

## Also a drop-in for Turborepo

For JS workspaces, systo reads `turbo.json` / `turbo.jsonc` as Turborepo
2.11.17 does: same config, same commands, no Node and no daemon, one 3.3 MB
binary (Turborepo's is ~54 MB). Its cache is stricter: six cases where
Turborepo reuses a result it shouldn't are closed, and unsupported keys are
reported, not ignored. It was faster on most public monorepos and slower on
some (e.g. n8n cached 530 ms vs 1 291 ms; astro cached 449 ms vs 412 ms).
Feature matrix: [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md). All numbers,
including losses: [docs/benchmarks.md](docs/benchmarks.md). Local cache only
(`.systo/cache`); CI cache example in
[docs/installing.md](docs/installing.md#sharing-the-cache-in-ci).

## How it was made

systo was written by coding agents (Claude, Anthropic's coding agent, and
others) over a few days in December 2026, with a person giving direction and
reviewing. Turborepo 2.11.17 and its behaviour were the reference; a parity
suite against the real turbo binary, a model-checked scheduler and benchmarks
on public repos were the judges. The commit history is the real one.

## Reading the code

| | |
|---|---|
| [systo/cache](systo/cache) | local task cache: store, restore, prune |
| [systo/sched](systo/sched) | model-checked scheduler model for the executor |
| [systo/init](systo/init) | `init`: package snapshots and diffing to suggest a config |
| [systo/config](systo/config), [systo/v2](systo/v2) | v1 `turbo.json` loader and v2 `systo.toml` / `workspace.blood` loader |
| [systo/exec](systo/exec), [systo/watch](systo/watch) | task executor and watch mode |
| [ui](ui) | the systo Compare app |
| [parity](parity), [bench](bench) | parity harness against pinned turbo; benchmark script and chart |

## Docs

[Blood workspaces](docs/blood.md) · [Installing](docs/installing.md) ·
[Configuration](docs/configuration.md) · [Compatibility](docs/COMPATIBILITY.md) ·
[Benchmarks](docs/benchmarks.md) · [For agents](docs/agents.md) ·
[Contributing](CONTRIBUTING.md) · [All docs](docs/README.md)

MIT licensed.

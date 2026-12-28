<div align="center">

<img src="docs/images/systo-mark.svg" alt="systo" width="96">

**systo — Turborepo's cache, stricter and 16× smaller.**

Drop-in for your `turbo.json`: 2–5× less runner overhead on most repos, six
cache-correctness bugs that Turborepo still has are fixed, a 3.3 MB binary, and
it works in repos with no task runner at all.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/BURN43/systo/actions/workflows/ci.yml/badge.svg)](https://github.com/BURN43/systo/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/systo/beta.svg)](https://www.npmjs.com/package/systo)
[![Release](https://img.shields.io/github/v/release/BURN43/systo.svg)](https://github.com/BURN43/systo/releases)

</div>

![systo Compare measuring react-router: today's build 7.8 s, systo first run 6.7 s, cached 23 ms](docs/images/systo-hero.gif)

```sh
brew tap BURN43/tap && brew install systo
npm install --save-dev systo@beta && npx systo run build
curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh
```

Already have a `turbo.json`? Swap `turbo` for `systo`: `npx systo run build`.
No task runner yet? `npx systo init` suggests a `turbo.json`.

## Why systo

1. **Up to 5.5× less runner overhead.** Planning, hashing and cache replay are
   faster than Turborepo 2.11.17: on create-t3-turbo a dry run takes 8.3 ms vs
   17.1 ms and a fully cached run 10.3 ms vs 15.9 ms. On a private 21-package
   Next.js monorepo with 156 MB of build outputs, a fully cached run takes 81 ms
   with systo vs 150 ms with Turborepo (21 tasks, hyperfine 10 runs). Losses
   stay visible: cold runs on create-t3-turbo are 1.19× slower, cached runs on
   astro are 1.09× slower, and peak memory is higher on monorepo-benchmarks
   (192 vs 94 MiB cached) but lower on 10 of 11 public repos.
   [Chart](docs/images/bench.svg) · [Numbers and method](docs/benchmarks.md).
   On big public repos, astro (1 238 tasks) and n8n match Turborepo's task graph
   and invalidation exactly; the rest, including open findings, are in
   [bench/BIGREPOS.md](bench/BIGREPOS.md).
2. **Model-checked scheduler.** `verify` explores the scheduler model and its
   mutation tests must catch dependency, concurrency and fail-stop bugs; a
   conformance layer records the real scheduler's decisions and replays every
   trace through the model. A wrong cache hit is the failure that matters.
   [systo/sched/sched_tests.blood](systo/sched/sched_tests.blood) ·
   [parity](parity/README.md).
3. **Every repo, runner or not.** Reads your existing `turbo.json` unchanged.
   Repos without a task runner get `systo init` or the Compare app; `systo.toml`
   runs Go, Rust, Python and mixed repos, and `workspace.blood` needs no config.
   On big repos, `systo init` found tasks in react-router (31), hoppscotch (14)
   and supabase (30). On react-router's real build (same 10 packages as its
   `pnpm run build`, wireit and systo caches off for the first run), today's
   build took 7.8 s, systo's first run 6.7 s (about 1.15×), and a cached run
   23 ms (10 of 10 tasks cached; outputs restored byte-identically).
   [bench/BIGREPOS.md](bench/BIGREPOS.md) ·
   [docs/configuration.md](docs/configuration.md).
4. **Built for coding agents.** Agents build and test constantly; cached
   results save time and tokens. [docs/agents.md](docs/agents.md) lists the
   commands, `--dry=json` fields, exit codes and rules, with a copyable prompt.
5. **Built with Blood.** One ~3.3 MB native binary (Turborepo's install tree is
   ~55 MB), no Node.js runtime, no daemon, written in Blood. The Compare app is
   a native macOS app on Blood's UI library. [Sizes](docs/benchmarks.md).

## Install

Prebuilt binaries are on the
[GitHub Releases page](https://github.com/BURN43/systo/releases) together with
`SHA256SUMS`. The three lines above are Homebrew, npm (`systo@beta`, the
prerelease on the `beta` dist-tag) and the install script
(checksum-verified, installs to `~/.local/bin/systo`); options, manual installs
and the **systo Compare** app (macOS, beta) are in
[docs/installing.md](docs/installing.md).

## Quick start

### Turborepo repo

systo reads your existing `turbo.json`, so trying it means swapping one command:

```sh
npx systo run build          # or: systo run build
systo run lint test --filter=web...
systo run build --config other.json   # use another config file (also SYSTO_CONFIG)
```

No task runner yet (plain pnpm/npm/yarn/bun workspaces)? `npx systo init`
suggests a `turbo.json` (`--print` shows it, `--observe` learns outputs from a
baseline build); see [docs/configuration.md](docs/configuration.md).

The cache lives in `.systo/cache` inside the monorepo. `systo --dry=json` shows
the task graph, inputs and hashes without running anything; `systo build --force`
ignores cache hits.

### Any language (`systo.toml`)

Write a `systo.toml` at the repo root and run shell commands in any language:

```toml
[tasks.build]
depends_on = ["^build"]
inputs = ["src/**"]
outputs = ["dist/**"]

[packages."api"]
dir = "services/api"
deps = ["core"]

[packages."core"]
dir = "services/core"

[packages."api".tasks.build]
command = "go build ./..."
```

Or just add a `workspace.blood` with `members` globs: Blood packages get
default `build` and `test` tasks with no config file. Full schema and rules:
[docs/configuration.md](docs/configuration.md).

### Use with your coding agent

Coding agents build and test constantly. Give yours systo so repeated runs
come from the local cache and the task plan is explicit. Copy this prompt:

```text
Set up systo from https://github.com/BURN43/systo and read docs/agents.md. Use `systo run` for build, test and lint in this repo.
```

[docs/agents.md](docs/agents.md) covers the commands, `--dry=json` fields, exit
codes and rules for agents.

### Sharing the cache in CI

systo has no remote cache (yet). In CI, keep the local cache between runs with
your CI's cache step, so unchanged packages come from cache on every pipeline.
GitHub Actions:

```yaml
- uses: actions/cache@v4
  with:
    path: .systo/cache
    key: systo-${{ runner.os }}-${{ github.sha }}
    restore-keys: systo-${{ runner.os }}-
- run: |
    curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh
    echo "$HOME/.local/bin" >> "$GITHUB_PATH"
- run: systo run build test lint
```

Each run restores the newest cache from earlier runs, then saves its own.
A cache entry is only reused when all task inputs match, as locally.

## Benchmarks

![Fully cached run and one-file change times, systo vs Turborepo 2.11.17](docs/images/bench.svg)

Measured by `sh bench/run.sh` against Turborepo 2.11.17 on public monorepos
(Apple M5, 16 GB RAM, macOS 27.0.1; hyperfine mean over 5 runs). Current
snapshot, 2026-12-28:

| Repository (packages) | Dry run | Cold run | Fully cached | One-file change |
|---|---|---|---|---|
| create-t3-turbo (13 packages) | 2.07x faster | 1.19x slower (loss) | 1.54x faster | 1.04x slower (loss) |
| langfuse (14 packages) | 2.00x faster | 1.40x faster | 3.06x faster | 3.58x faster |
| documenso (16 packages) | 1.37x faster | 1.11x faster | 2.19x faster | 2.77x faster |
| ui (6 packages) | 4.92x faster | 1.59x faster | 4.72x faster | 2.90x faster |
| monorepo-benchmarks (110 packages) | 2.89x faster | 1.22x faster | 3.53x faster | 4.74x faster |
| turborepo (19 packages) | 1.98x faster | 1.67x faster | 2.46x faster | 3.83x faster |
| nuxt (76 packages) | 1.78x faster | 1.12x slower (loss) | 2.25x faster | 1.60x faster |
| astro (619 packages) | 2.20x faster | 1.11x slower (loss) | 1.09x slower (loss) | 1.13x slower (loss) |
| prisma (137 packages) | 1.64x faster | 1.00x slower (loss) | 1.43x faster | 3.87x faster |
| n8n (129 packages) | 2.42x faster | 1.20x faster | 2.44x faster | 5.47x faster |

Where systo is slower, it is listed too: cold runs on create-t3-turbo are 19%
slower, cached runs on astro are 1.09× slower, and peak memory is higher than
Turborepo on monorepo-benchmarks (192 MiB vs 94 MiB cached) while lower on the
other ten repositories. Executable size is 3327 KiB vs 53873 KiB.

These numbers measure runner overhead and skipped work, not build speed: real
builds still spend their time in your scripts, which both tools invoke through
your package manager. What is measured, how to reproduce it, and the full
tables (including losses and method): [docs/benchmarks.md](docs/benchmarks.md).
Raw generated output: [bench/RESULTS.md](bench/RESULTS.md). Big public repos:
[bench/BIGREPOS.md](bench/BIGREPOS.md).

## Compatibility

systo targets Turborepo 2.11.17. See
[docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) for the feature matrix and known
differences.

In short: no remote cache (by design), no watch mode for `systo.toml` v2 repos
yet, no TUI/daemon/prune, yarn and bun lockfiles are hashed whole, and
unsupported Turborepo keys and flags are refused or reported rather than
silently ignored.

## Platforms

| Platform | Status |
|---|---|
| macOS arm64 | Prebuilt binary, macOS 14.4 or newer (ad-hoc signed) |
| Linux x86-64 | Prebuilt static musl binary, any distribution including Alpine |
| Linux arm64 | Prebuilt static musl binary, any armv8 distribution |
| Windows | Use WSL (Linux binary). Native build experimental (Blood's Windows support is experimental), no prebuilt binary; planned |
| systo Compare app | macOS arm64 only in this beta; Linux and Windows planned |

Intel Macs have no prebuilt binary.

## How it works

- **Written in Blood**, a small native language; the binary statically includes
  the parts of Blood's standard library it uses.
- **Local content-addressed cache.** Each task's inputs are hashed; on a hit,
  outputs are restored byte-identical and the log is replayed.
- **No daemon and no Node.js runtime.** One process runs the task graph; your
  package scripts still run through your package manager.
- **No remote cache, by design.** Blood's TLS is unaudited, so the cache is
  local only. Remote cache support is a later candidate.

## Contributing

Bug reports, Turborepo compatibility gaps, and pull requests are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md) for building and testing, and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations. Agents
should start with [AGENTS.md](AGENTS.md).

Compare app source lives in `ui/` (its own Blood package, not a root workspace
member): `cd ui && blood check && blood test --all-reaching && blood lint`.
See [ui/README.md](ui/README.md) for lookup order, process audit and tests.

Releasing is documented in [docs/releasing.md](docs/releasing.md). All docs
are indexed in [docs/README.md](docs/README.md).

## License

MIT

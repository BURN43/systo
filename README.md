# systo

**The simplicity of Turborepo. Without the JavaScript limitation.**

A fast, language-agnostic monorepo task runner in a single native binary: run,
orchestrate and cache tasks across any programming language.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/BURN43/systo/actions/workflows/ci.yml/badge.svg)](https://github.com/BURN43/systo/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/systo.svg)](https://www.npmjs.com/package/systo)
[![Release](https://img.shields.io/github/v/release/BURN43/systo.svg)](https://github.com/BURN43/systo/releases)

## Why systo

- **Drop-in for Turborepo 2.11.17.** Reads your existing `turbo.json` and
  workspace; swap `turbo` for `systo`.
- **Language-agnostic.** `systo.toml` runs commands in any language (Python, Go,
  Rust, mixed), and `workspace.blood` / `package.blood` work with no config
  file. JS workspaces keep working as before.
- **One small native binary.** About 3 MB, no Node.js runtime required, no
  daemon, local content-addressed cache, and no wrong cache hits. Parity and
  benchmarks are scripted and include the cases where systo loses.

## Install

Prebuilt binaries are published on the
[GitHub Releases page](https://github.com/BURN43/systo/releases) together with
`SHA256SUMS`.

Platforms: macOS (Apple silicon) and Linux x64/arm64. **Windows: use WSL for now** —
WSL 2 runs the Linux binary. A native Windows build is planned.

**npm** (package `systo`, command `systo`):

```sh
npm install --save-dev systo
npx systo build
```

**Homebrew** (macOS arm64 and Linux):

```sh
brew tap BURN43/tap
brew install systo
```

**Install script** (verifies the release checksum, installs to `~/.local/bin/systo`,
no sudo):

```sh
curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh
```

**systo Compare** (macOS app, beta): download
`systo-compare-<version>-macos-arm64.dmg` and `SHA256SUMS` from the
[release page](https://github.com/BURN43/systo/releases), verify with
`shasum -a 256 -c --ignore-missing SHA256SUMS`, drag **systo Compare** to
Applications, and on first open right-click → **Open** (ad-hoc signed, not
notarized). It compares systo with Turborepo on a monorepo: paste a local
folder path or git URL (cloned shallowly), press **Compare**, and it runs
`turbo --dry=json` and `systo --dry=json` only — no repository script is
executed. The result is a short summary such as `systo 800ms · Turborepo 2.1s · 2.6×
faster`; differing ids, raw output and **Run for real** live under
**Details**, and a real run asks for explicit confirmation for that repo and
task.

See [docs/installing.md](docs/installing.md) for options, manual installs and
platform details.

## Quick start

### Turborepo repo

systo reads your existing `turbo.json`, so trying it means swapping one command:

```sh
npx systo build          # or: systo run build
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
- run: npx systo run build test lint
```

Each run restores the newest cache from earlier runs, then saves its own.
A cache entry is only reused when all task inputs match, as locally.

## Use with your coding agent
Coding agents build and test constantly. Give yours systo so repeated runs
come from the local cache and the task plan is explicit. Copy this prompt:
```text
Set up systo from https://github.com/BURN43/systo and read docs/agents.md. Use `systo run` for build, test and lint in this repo.
```
[docs/agents.md](docs/agents.md) covers the commands, `--dry=json` fields, exit
codes and rules for agents.

## Benchmarks

Measured by `sh bench/run.sh` against Turborepo 2.11.17 on public monorepos
(Apple M5, 16 GB RAM, macOS 27.0.1; hyperfine mean over 5 runs). Current
snapshot, 2026-12-28:

| Repository (packages) | Dry run | Cold run | Fully cached | One-file change |
|---|---|---|---|---|
| create-t3-turbo (13) | 5.10x faster | 1.04x slower (loss) | 4.43x faster | 1.17x faster |
| langfuse (14) | 1.33x faster | 1.63x faster | 2.02x faster | 2.35x faster |
| documenso (16) | 1.23x faster | 1.26x faster | 1.49x faster | 2.27x faster |
| ui (6) | 1.82x faster | 1.75x faster | 2.49x faster | 2.07x faster |
| monorepo-benchmarks (110) | 1.09x faster | 1.63x faster | 1.25x faster | 2.11x faster |
| turborepo (19) | 1.43x faster | 1.88x faster | 1.78x faster | 2.93x faster |

Where systo is slower, it is listed too: cold runs on create-t3-turbo are 4%
slower, and peak memory is higher than Turborepo on several repositories
(147 MiB vs 14 MiB on monorepo-benchmarks) while lower on others. Executable
size is 1886 KiB vs 53873 KiB.

What is measured, how to reproduce it, and the full tables (including losses
and method): [docs/benchmarks.md](docs/benchmarks.md). Raw generated output:
[bench/RESULTS.md](bench/RESULTS.md).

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

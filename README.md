<div align="center">

<img src="docs/images/systo-mark.svg" alt="systo" width="88">

# systo

**A drop-in replacement for Turborepo with a stricter cache, in a 3.3 MB binary.**

Same `turbo.json`. Same commands. No Node.js, no daemon.

[![CI](https://github.com/BURN43/systo/actions/workflows/ci.yml/badge.svg)](https://github.com/BURN43/systo/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/BURN43/systo?include_prereleases)](https://github.com/BURN43/systo/releases)
[![npm](https://img.shields.io/npm/v/systo/beta.svg)](https://www.npmjs.com/package/systo)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![systo Compare measuring react-router: today's build 7.8 s, systo first run 6.7 s, cached 23 ms](docs/images/systo-hero.gif)

</div>

## Try it

```sh
curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh
cd your-turborepo
systo run build          # instead of: turbo run build
```

Or with npm: `npm install --save-dev systo@beta`; with Homebrew: `brew install BURN43/tap/systo`. macOS arm64 and Linux
(x64, arm64); Windows via WSL. This is a **beta**.

No `turbo.json` yet? `systo init` suggests one for a plain pnpm/npm/yarn/bun
workspace.

## Why

**Less waiting on the runner.** Measured against Turborepo 2.11.17 on public
monorepos, same machine, both native binaries:

| Repo | Nothing changed (cached) | One file changed |
|---|---|---|
| n8n (129 packages) | **530 ms** vs 1 291 ms | **711 ms** vs 3 890 ms |
| langfuse (14) | **117 ms** vs 359 ms | **268 ms** vs 959 ms |
| monorepo-benchmarks (110) | **1.08 s** vs 3.83 s | **1.31 s** vs 6.20 s |
| astro (619) | 449 ms vs **412 ms** | 15.8 s vs **14.0 s** |

systo is faster on most repos and slower on some: astro above, and first runs
without a cache on four repos (up to 1.19×). All numbers, including the
losses: [docs/benchmarks.md](docs/benchmarks.md).

**A stricter cache.** A wrong cache hit ships stale code. systo closes six
cases where Turborepo reuses a result it shouldn't, for example a file edited
while the task runs, a path like `app/[id]/page.tsx`, or a `file:` dependency
outside the repo. [The full list](docs/COMPATIBILITY.md#intended-differences-where-systo-is-stricter-than-turborepo).

**Small.** One 3.3 MB binary (Turborepo installs ~54 MB) and less memory on
10 of 11 tested repos.

**Works without a task runner.** The macOS app *systo Compare* measures your
repo: today's build, systo's first run, systo cached. Above: react-router,
7.8 s → 23 ms when nothing changed.

**Made for coding agents.** Agents rebuild and retest all day. Give yours
[docs/agents.md](docs/agents.md):

```text
Set up systo from https://github.com/BURN43/systo and read docs/agents.md. Use `systo run` for build, test and lint in this repo.
```

## Good to know

- Reads `turbo.json` / `turbo.jsonc` as Turborepo 2.11.17 does; unsupported
  keys are reported, not ignored. [Compatibility](docs/COMPATIBILITY.md).
- Local cache only (`.systo/cache`); no remote cache yet. For CI, keep it with
  your CI's cache step: [example](docs/installing.md#sharing-the-cache-in-ci).
- Not only JavaScript: `systo.toml` runs Go, Rust, Python or mixed repos.
  [Configuration](docs/configuration.md).
- Blood workspaces (`workspace.blood` / `package.blood`): one `systo run test`
  caches per member and passes `BLOOD_*` toolchain vars. [Blood](docs/blood.md).
- Tested on large public repos (astro, n8n, nuxt, prisma, react-router, …):
  [bench/BIGREPOS.md](bench/BIGREPOS.md).
- Written in [Blood](https://blood-lang.org); the scheduler is model-checked.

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

[Installing](docs/installing.md) · [Configuration](docs/configuration.md) ·
[Compatibility](docs/COMPATIBILITY.md) · [Benchmarks](docs/benchmarks.md) ·
[For agents](docs/agents.md) · [Contributing](CONTRIBUTING.md) ·
[All docs](docs/README.md)

MIT licensed.

# clot — The simplicity of Turborepo. Without the JavaScript limitation.

A fast, lightweight, language-agnostic task runner for monorepos. Run,
orchestrate, and cache tasks across any programming language — with a single
binary.

- **Drop-in compatibility with Turborepo 2.11.17.** Reads your existing
  `turbo.json` and workspace; swap `turbo` for `clot`.
- **Language-agnostic task execution.** `clot.toml` defines tasks for any
  language (Python, Go, Rust, mixed), and JS workspaces keep working as before.
- **~3 MB standalone binary** (Turborepo: ~54 MB). One executable, no install tree.
- **No Node.js runtime required.** Your package scripts still run through your
  package manager.
- **Native Blood workspace support.** `workspace.blood` and `package.blood` are
  understood with no config file at all.

clot is written in [Blood](https://github.com/anomalyco/blood). Every task
produces the same task graph, hashes and cache hits/misses as Turborepo 2.11.17
in the parity suite (`parity/`), and its cache never serves a wrong hit. See
[docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) for what is supported and what
is not.

## Install

Prebuilt binaries cover macOS arm64 (macOS 14.4 or newer), Linux x86-64 and
Linux arm64. Intel Macs and Windows have no prebuilt binary.

With the install script (verifies the release checksum, installs to
`~/.local/bin/clot`, no sudo):

```sh
curl -fsSL https://raw.githubusercontent.com/BURN43/clot/main/install.sh | sh
```

With npm (the npm name `clot` is taken, so the package is `clot-run` and the
command is still `clot`):

```sh
npm install --save-dev clot-run
npx clot build
```

### clot Compare (macOS app, beta)

A native app that compares clot with Turborepo on a monorepo (macOS arm64,
14.4+, needs `npm i -g turbo`). Download `clot-compare-<version>-macos-arm64.dmg`
and `SHA256SUMS` from the [release page](https://github.com/BURN43/clot/releases),
verify with `shasum -a 256 -c --ignore-missing SHA256SUMS`, drag **clot Compare**
to Applications, and on first open right-click → **Open** (ad-hoc signed, not
notarized). Windows and Linux app builds: later.

See [docs/installing.md](docs/installing.md) for options, manual installs and
platform details. No release has been tagged yet; the commands above work from
the first `v*` release.

## Quickstart

### Turborepo repo (v1 config)

clot reads your existing `turbo.json`, so trying it means swapping one command:

```sh
clot build                   # same as: clot run build
clot run lint test --filter=web...
```

A tiny workspace with two packages, where `b` depends on `a`:

```sh
mkdir -p my-monorepo/packages/a my-monorepo/packages/b
cd my-monorepo

cat > package.json <<'EOF'
{
  "name": "my-monorepo",
  "private": true,
  "workspaces": ["packages/*"]
}
EOF

cat > turbo.json <<'EOF'
{
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    }
  }
}
EOF

cat > .gitignore <<'EOF'
node_modules/
dist/
.clot/
EOF

cat > packages/a/package.json <<'EOF'
{
  "name": "@acme/a",
  "scripts": { "build": "mkdir -p dist && echo built-a > dist/out.txt" }
}
EOF

cat > packages/b/package.json <<'EOF'
{
  "name": "@acme/b",
  "dependencies": { "@acme/a": "workspace:*" },
  "scripts": { "build": "mkdir -p dist && echo built-b > dist/out.txt" }
}
EOF
```

Run it, then run it again:

```sh
$ clot build
@acme/a:build: cache miss, executing 74fe3c5a...
...
@acme/b:build: cache miss, executing 9b6b772c...
...

$ clot build
@acme/a:build: cache hit, replaying logs 74fe3c5a...
@acme/b:build: cache hit, replaying logs 9b6b772c...
```

The cache lives in `.clot/cache` inside the monorepo. `clot --dry=json` shows
the task graph, inputs and hashes without running anything; `clot build
--force` ignores cache hits. Keep build outputs in `.gitignore`, as with
Turborepo.

### Any language (v2 config) or Blood workspace

Write a `clot.toml` at the repo root and run shell commands in any language:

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
[docs/config-v2.md](docs/config-v2.md).

## v1 vs v2

| | v1 | v2 |
|---|---|---|
| Config | `turbo.json` (+ package `turbo.json`) | `clot.toml` (or `workspace.blood` alone) |
| Packages | JS/TS workspaces (`pnpm-workspace.yaml`, `package.json` `workspaces`) | Any directory, JS packages, and Blood packages |
| Tasks | Package manager scripts | `command = "..."` (`sh -c`) or package scripts |
| Features | Full CLI, watch mode, Turborepo parity | Same graph, hashing, local cache and executor; no watch mode yet |

Having both `turbo.json` and `clot.toml` in one directory is an error: keep
one. Which loader is chosen is described in [docs/config-v2.md](docs/config-v2.md).

## What is supported

- **Workspaces:** `pnpm-workspace.yaml` or `workspaces` in the root
  `package.json`; pnpm and npm lockfiles are parsed into per-package
  dependency closures, yarn and bun lockfiles are hashed whole.
- **Config:** Turborepo 2.x `turbo.json` (`tasks`, not the 1.x `pipeline`),
  root `globalDependencies`, `globalEnv`, `globalPassThroughEnv`, `cacheDir`,
  `cacheMaxSize`, root `concurrency`, `envMode`, and package `turbo.json` with
  `"extends": ["//"]`.
- **Tasks:** `dependsOn` (`task`, `^task`, `pkg#task`), `inputs` (globs,
  `$TURBO_DEFAULT$`, `$TURBO_ROOT$`, `!` negations), `outputs` (globs and
  negations), `cache`, `env`, `passThroughEnv`, `persistent`, `outputLogs`.
- **Environment:** strict and loose modes (`envMode`, `--env-mode`) and
  framework environment inference (`--framework-inference`).
- **CLI:** `clot run <task>...`, the shorthand `clot <task>`, `clot dev` for
  persistent tasks, `--filter` (names, `*` globs, `pkg...`, `...pkg`, `^`,
  `!`, directories, git ranges `[main...HEAD]`), `--concurrency`, `--force`,
  `--continue`, `--dry[=text|json]`, `--summarize`, `--cache`, `--cache-dir`,
  `--cache-compression=zstd`, `--output-logs`, `--env-mode`,
  `--framework-inference`, `--watch`, `--color`/`--no-color`, `-v`.
- **Cache:** local content-addressed cache, restored byte-identical; success
  is stored and a cache hit restores outputs and replays the log.
- **Positions:** every Turborepo 2.11.17 key, flag and feature, with the
  reason, is listed in [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md).

## Benchmarks

Measured by `sh bench/run.sh` against Turborepo 2.11.17 on public monorepos
(Apple M5, 16 GB RAM, macOS 27.0.1; hyperfine mean over 5 runs). Full method,
timings with stddev and memory numbers: [bench/RESULTS.md](bench/RESULTS.md).

| Repository (packages) | Dry run | Cold run | Fully cached | One-file change |
|---|---|---|---|---|
| create-t3-turbo (13) | 5.10x faster | 1.04x slower (loss) | 4.43x faster | 1.17x faster |
| langfuse (14) | 1.33x faster | 1.63x faster | 2.02x faster | 2.35x faster |
| documenso (16) | 1.23x faster | 1.26x faster | 1.49x faster | 2.27x faster |
| ui (6) | 1.82x faster | 1.75x faster | 2.49x faster | 2.07x faster |
| monorepo-benchmarks (110) | 1.09x faster | 1.63x faster | 1.25x faster | 2.11x faster |
| next.js | 1.21x faster | not measured | not measured | not measured |
| turborepo (19) | 1.43x faster | 1.88x faster | 1.78x faster | 2.93x faster |

Where clot is slower, it is listed too: cold runs on create-t3-turbo are 4%
slower, and peak memory is higher than Turborepo on several repositories
(147 MiB vs 14 MiB on monorepo-benchmarks) while lower on others. Executable
size is 1886 KiB vs 53873 KiB.

## Known differences from Turborepo

- **No remote cache.** By design: Blood's TLS is unaudited, so v1 is local
  only; `remote:` parts of `--cache` are accepted and do nothing. The
  Turborepo remote cache API is a later candidate.
- **No watch mode for v2.** `--watch` works for `turbo.json` repos only.
- **No TUI, daemon, generators, `prune` or `turbo` subcommands.** Run
  summaries and `--dry=json` use clot's own documented format rather than
  Turborepo's undocumented one. Unsupported Turborepo flags are refused by
  name, not ignored.
- **yarn and bun lockfiles are hashed whole,** which can cause more cache
  misses than Turborepo; it never causes a wrong cache hit.
- **Stricter inputs:** symlinked files and sparse checkouts are hashed, not
  dropped; unparseable pnpm/npm lockfiles and unsupported config keys are
  errors, not silent fallbacks.
- **Cache format differs.** A Turborepo cache directory cannot be shared with
  clot; hashes differ too.
- **No Blood toolchain needed, but the CLI is not Node.** The npm `clot-run`
  wrapper adds about 25 ms per invocation; install the binary directly with
  `install.sh` or set `CLOT_BINARY` to skip the wrapper.

## Documentation

- [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) — feature matrix against
  Turborepo 2.11.17
- [docs/config-v2.md](docs/config-v2.md) — `clot.toml` and Blood workspaces
- [docs/installing.md](docs/installing.md) — install options and platforms
- [docs/adr/](docs/adr/) — architecture decisions
- [bench/RESULTS.md](bench/RESULTS.md) — benchmark results
- [parity/README.md](parity/README.md) — parity harness and scenarios
- [docs/superpowers/specs/2026-12-28-clot-design.md](docs/superpowers/specs/2026-12-28-clot-design.md)
  — design
- [clot/README.md](clot/README.md) — package map for contributors
- [ui/](ui/) — contributor check TUI (not part of the CLI)

## Development

The design is in
[docs/superpowers/specs/2026-12-28-clot-design.md](docs/superpowers/specs/2026-12-28-clot-design.md),
architecture decisions in [docs/adr/](docs/adr/), and the package map in
[clot/README.md](clot/README.md). Parity against pinned Turborepo is described
in [parity/README.md](parity/README.md); the benchmark harness is in
[bench/](bench/) ([results](bench/RESULTS.md)). See
[docs/releasing.md](docs/releasing.md) for releasing.

### Check UI (`ui/`)

`ui/` is a small Blood TUI to run and watch the checks live. It is its own
package (not a root workspace member), so normal test runs do not build it.

```sh
cd ui
blood run              # or: blood build checkui.main -o out/ui && ./out/ui
```

- Up/Down or `j`/`k` select a step; Enter runs it; `a` runs all; `r` reruns the
  last set; `f` edits the `blood test -k` filter (Enter runs it); `p` cycles the
  parity scenario; `q` quits. The same actions are available as buttons.
- Steps: blood check, blood test, blood test -k, blood lint, build clot, exec
  stop-check/dev-check, parity harness tests, and one parity scenario (or all).
  Commands run from the repo root under `nice -n 19`.
- Each step shows pending/running/pass/fail, live elapsed time and its output
  tail. A run writes `ui/reports/last-run.json` (structured) and
  `ui/reports/last-run.html` (static report) for CI artifacts or Pages.
- Headless for CI: `cd ui && blood run -- --headless [--all|--only id,id]
  [--filter TEXT] [--scenario NAME] [--verbose]`.
- Check the UI itself with `cd ui && blood check && blood test && blood lint`.

## License

MIT

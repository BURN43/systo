# clot

**A Turborepo-compatible monorepo task runner, written in [Blood](https://github.com/anomalyco/blood).**

clot runs `build`, `test`, `lint` and your other package scripts across a
JavaScript/TypeScript monorepo in dependency order, in parallel, and replays
results from a cache when nothing relevant changed. It reads your existing
`turbo.json`, so trying it means swapping one command:

```sh
clot build            # same as: clot run build
clot run lint test --filter=web...
```

It is a single static binary with no runtime dependency (your package
scripts still run through your package manager), and it is written in Blood.
On the public monorepos in [bench/RESULTS.md](bench/RESULTS.md) it has lower
startup and cached-run overhead than Turborepo 2.11.17 in most cases, and is
slower in some; the table includes both.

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

See [docs/installing.md](docs/installing.md) for options, manual installs and
platform details. No release has been tagged yet; the commands above work
from the first `v*` release.

## Quickstart

Make a tiny workspace with two packages, where `b` depends on `a`:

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

## What is supported

- **Workspaces:** `pnpm-workspace.yaml` or `workspaces` in the root
  `package.json`; pnpm and npm lockfiles are parsed into per-package
  dependency closures, yarn and bun lockfiles are hashed whole.
- **Config:** Turborepo 2.x `turbo.json` (`tasks`, not the 1.x `pipeline`),
  root `globalDependencies`, `globalEnv`, `globalPassThroughEnv`,
  `cacheDir`, root `concurrency`, and package `turbo.json` with
  `"extends": ["//"]`.
- **Tasks:** `dependsOn` (`task`, `^task`, `pkg#task`), `inputs` (globs,
  `$TURBO_DEFAULT$`, `$TURBO_ROOT$`, `!` negations), `outputs` (globs and
  negations), `cache`, `env`, `passThroughEnv`, `persistent`, `outputLogs`.
- **Environment:** strict and loose modes (`envMode`, `--env-mode`) and
  framework environment inference (`--framework-inference`).
- **CLI:** `clot run <task>...`, the shorthand `clot <task>`, `clot dev` for
  persistent tasks, `--filter` (names, `*` globs, `pkg...`, `...pkg`, `^`,
  `!`, directories), `--concurrency`, `--force`, `--continue`,
  `--dry[=text|json]`, `--summarize`, `--cache`, `--cache-dir`,
  `--output-logs`, `--env-mode`, `--framework-inference`, `-v`.
- **Cache:** local content-addressed cache, restored byte-identical; success
  is stored and a cache hit restores outputs and replays the log.

## Known differences from Turborepo

- **No remote cache.** v1 is local-only; `remote:` parts of `--cache` do
  nothing. The Turborepo remote cache API is planned for a later version.
- **No `--affected` or git-range filters.** Filters like `[main...HEAD]` and
  `tag:` are refused with a message.
- **No watch mode, TUI, daemon, generators or `prune`.** Run summaries and
  `--dry=json` use clot's own documented format rather than Turborepo's
  undocumented one.
- **yarn and bun lockfiles are hashed whole.** This can cause more cache
  misses than Turborepo; it never causes a wrong cache hit.
- **Unsupported config is an error, not ignored.** `turbo.json` keys that
  would change the task graph, hashing or outputs and are not implemented
  fail with the key name. Harmless keys (`$schema`, `ui`, `daemon`, `tags`,
  `boundaries`, `telemetry`) are accepted and ignored.
- **No Blood toolchain needed, but the CLI is not Node.** The npm `clot-run`
  wrapper adds about 25 ms per invocation; install the binary directly with
  `install.sh` or set `CLOT_BINARY` to skip the wrapper.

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

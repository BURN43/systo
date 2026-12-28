# Contributing to systo

Thanks for helping. Bug reports, compatibility gaps against Turborepo, and
pull requests are all useful. Issues and PRs are tracked on GitHub; please
follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Build and check

systo is written in [Blood](https://github.com/anomalyco/blood). The toolchain
version is pinned in `.blood-version` (currently **0.0.25**). With `blood` on
your `PATH`:

```sh
blood check
blood test
blood lint
sh scripts/check-local.sh    # full local check before pushing
```

`sh scripts/check-local.sh` builds the binary and runs the test, lint, parity,
npm and packaging checks available on your machine. Harness requirements and
individual steps are in [parity/README.md](parity/README.md).

To build just the CLI:

```sh
blood build systo.main -o out/systo
./out/systo --version
```

Blood is pre-alpha: use `blood guide`, `blood map` and `blood show` instead of
guessing at APIs or diagnostics. The package map for the source tree is
[systo/README.md](systo/README.md); the design is in
[docs/internal/design-spec.md](docs/internal/design-spec.md) and decisions are
in [docs/adr/](docs/adr/).

## How parity tests work

systo aims to match **Turborepo 2.11.17** — task graph, hashes, cache hits and
misses, and outputs. The parity harness in [parity/](parity/) runs the same
scenario (fixture monorepo plus steps: run, edit, set env, delete, read)
against both runners, normalizes what happened, and compares the results
against committed baselines. It also checks that the harness catches a wrong
cache hit.

```sh
cd parity && pnpm install
cd ..
blood build systo.main -o out/systo
node parity/run.ts --runner systo --systo-bin out/systo --baseline
node parity/run.ts --compare turbo,systo --systo-bin out/systo
```

All scenarios are expected to pass, except entries in
`parity/expected-failures.json`. That list may only shrink: when your change
makes a scenario pass, remove it from the list.

## Benchmarks

Benchmarks are reproducible and include the cases where systo loses. If you
change a hot path, run `sh bench/run.sh` and update the numbers rather than
making claims without measurement. Method and current tables:
[docs/benchmarks.md](docs/benchmarks.md).

## Design constraints

- **Never a wrong cache hit.** When unsure whether inputs changed, miss.
- **No remote cache, by design.** Blood's TLS is unaudited, so the cache is
  local only. Remote cache support is a later candidate; don't add network
  code for it now.
- **Written in Blood.** New building blocks are written in Blood; C through
  FFI is a named last resort.
- Keep the binary small and dependency-free where practical.

## Pull requests

- Keep changes focused; include a test for new behaviour.
- Update user-facing docs when flags, config or behaviour change.
- For larger design changes, open an issue first.

AI agents should also read [AGENTS.md](AGENTS.md).

# Notes for AI agents

systo is a Turborepo-compatible monorepo task runner written in Blood. Read
[CONTRIBUTING.md](CONTRIBUTING.md) for the human guide and
[docs/internal/design-spec.md](docs/internal/design-spec.md) for the design.

## Ground rules

- **Never a wrong cache hit.** When unsure whether inputs changed, miss.
- **Parity with Turborepo is tested, not assumed.** Behaviour is compared
  against a pinned `turbo` binary on fixture repos in `parity/`. See
  [parity/README.md](parity/README.md).
- **Written in Blood.** Missing building blocks are written or fixed in Blood
  (and offered upstream); C through FFI only as a named last resort.
- **No unmeasured claims.** Benchmarks are scripted, reproducible and include
  the cases we lose.
- Blood is pre-alpha. The toolchain version is pinned in `.blood-version`.
  Don't write Blood from memory: check with `blood guide`, `blood map` and
  `blood show`.

## Commands

- `blood check`, `blood test`, `blood lint`, `blood build`
- Parity: `node parity/run.ts --runner systo --systo-bin out/systo --baseline`
  (see [parity/README.md](parity/README.md) for all modes).
- Full local check: `sh scripts/check-local.sh` on macOS, and
  `sh scripts/check-linux.sh` for a Linux check. Run heavy work with
  `nice -n 19`, one thing at a time.

## Process notes

Internal contributor process docs live in `docs/internal/`:
[issue tracker](docs/internal/agents/issue-tracker.md),
[triage labels](docs/internal/agents/triage-labels.md) and
[domain docs](docs/internal/agents/domain.md).

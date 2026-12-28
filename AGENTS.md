# clot

clot is a Turborepo-compatible monorepo task runner written in Blood. The
design and its decisions live in
`docs/superpowers/specs/2026-12-28-clot-design.md`; read it before planning
work.

## Ground rules

- **Never a wrong cache hit.** When unsure whether inputs changed, miss.
- **Parity with Turborepo is tested, not assumed.** Behaviour is compared
  against a pinned `turbo` binary (run summaries and `--dry=json`) on fixture
  repos in `parity/`.
- **Written in Blood.** Missing building blocks are written or fixed in Blood
  (and offered upstream); C through FFI only as a named last resort.
- **No unmeasured claims.** Benchmarks are scripted, reproducible and include
  the cases we lose.
- Blood is pre-alpha. The toolchain version is pinned in `.blood-version`;
  use the `blood` skill for language, CLI and diagnostics. Don't write Blood
  from memory: check with `blood guide`, `blood map` and `blood show`.

## Commands

- `blood check` · `blood test` · `blood lint` · `blood build`
- Parity against pinned turbo: `node parity/run.ts --baseline --repeat 2`,
  clot vs turbo: `node parity/run.ts --runner clot --baseline`. CI adds
  `--expected-failures parity/expected-failures.json`: when a scenario starts
  passing, remove it from that list (it may only shrink). See
  `parity/README.md`.
- Full check before pushing (GitHub Actions are off): `sh scripts/check-local.sh`
  on the Mac, `sh scripts/check-linux.sh` for Linux (Kiri machine `clot-linux`;
  starts and stops it, runs a fresh clone with `HOME=/home/clot`). Run heavy
  work with `nice -n 19`, one thing at a time.

## Agent skills

### Issue tracker

Issues live in GitHub Issues of `BURN43/clot`, used through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default roles: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

# Images

- `systo-compare-empty.png`, `systo-compare-result.png`: Compare app demo states
  (`--demo empty`, `--demo result-public`), rendered with `--headless-render --frames 30`
  and scaled to 1400 px wide.
- `systo-hero.gif`: `empty → repo-public → measuring-public → measure-public`
  (react-router, no runner detected), each held ~1.6 s with a 0.25 s crossfade,
  1200 px wide, 10 fps, 32-color palette.
- `bench.svg`: generated from `bench/RESULTS.md` by `node bench/chart.mjs`
  (deterministic; re-run it after the final benchmark run).

## What the hero result shows, and how it was measured

The result frame is `--demo measure-public`: a real build of **react-router**
(commit `be57755bccfb`, 31 workspace packages, 30 build tasks). Measured
2026-12-28 on an Apple M5, 16 GB RAM, macOS 27.0.1, in a `cp -cR` copy of the
repo under the temp dir, all commands `nice -n 19`:

| step | result |
|---|---|
| today, `pnpm run build` (root script) | 7.52 s |
| systo first run (`--config cfg.json`) | 7.68 s |
| systo cached run (hyperfine `-N --warmup 1 --runs 5`) | 3.822 ± 0.057 s |

The flow is the app's measure flow: snapshot before, run today's build,
snapshot after, `systo init --print --before --after`, then `systo run build`
cold and cached. 12 of 30 tasks hit the cache; 15 playground build tasks
produce no `dist/**` (the learned output glob) and rerun each time. The demo
uses the rounded numbers 7.5 s / 7.7 s / 3.8 s. Details and the restore check
(351 files byte-identical) are in [bench/BIGREPOS.md](../../bench/BIGREPOS.md).

Reproduce (same machine):

```sh
cp -cR ~/Downloads/systo-testdata/big2/react-router "$TMPDIR/rr-copy"
cd "$TMPDIR/rr-copy" && nice -n 19 pnpm install --frozen-lockfile
nice -n 19 <systo> init --snapshot before.json
nice -n 19 pnpm run build
nice -n 19 <systo> init --snapshot after.json
nice -n 19 <systo> init --print --before before.json --after after.json > cfg.json
nice -n 19 <systo> run build --config cfg.json --cache-dir "$TMPDIR/rr-cache"
nice -n 19 hyperfine -N --warmup 1 --runs 5 \
  "<systo> run build --config cfg.json --cache-dir $TMPDIR/rr-cache"
```

The earlier dry-run demo state still exists: `--demo result-public` shows a
cal.com dry-run comparison (commit `f54cedca20f5`, 113 packages, 115 tasks):
`turbo run build --dry=json` 365.8 ± 51.9 ms vs `systo run build --dry=json`
383.2 ± 48.6 ms (+4.8 %, within the app's ±5 % band).

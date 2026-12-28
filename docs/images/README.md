# Images

- `systo-compare-empty.png`, `systo-compare-result.png`: Compare app demo states
  (`--demo empty`, `--demo result-public`), rendered with `--headless-render --frames 30`
  and scaled to 1400 px wide.
- `systo-hero.gif`: `empty → repo-public → measuring-public → measure-public`
  (react-router, no runner detected), each held ~1.6 s with a 0.25 s crossfade,
  1200 px wide, 10 fps, 32-color palette.
- `bench-dark.svg`, `bench-light.svg`: generated from `bench/RESULTS.md` by
  `node bench/chart.mjs` (deterministic; re-run it after the final benchmark
  run). `docs/benchmarks.md` embeds them with `<picture>`. Light mode has
  contrast-checked text (`#111`/`#555`) on white; dark keeps the original look.

## What the hero result shows, and how it was measured

The result frame is `--demo measure-public`: a real build of **react-router**
(commit `be57755bccfb`, 31 workspace packages, 10 build tasks in the same scope
as today's root script). Measured 2026-12-28 on an Apple M5, 16 GB RAM, macOS
27.0.1, in fresh `cp -cR` copies under the temp dir, all commands `nice -n 19`,
with `.wireit` dirs cleared and `WIREIT_CACHE=none` for every run:

| step | result |
|---|---|
| today, `pnpm run build` (root script, 10 of 31 projects) | 7.84 s |
| systo first run (`--config cfg.json --filter='./packages/**/*'`) | 6.76 s |
| systo cached run (hyperfine `-N --warmup 1 --runs 5`) | 23.3 ± 0.9 ms |

The flow is the app's measure flow: snapshot before, `init --print-scope`
(filters + wireit detection), run today's build with `WIREIT_CACHE=none`,
snapshot after, `init --print --before --after`, then `systo run build
--filter=…` cold and cached with `WIREIT_CACHE=none`. All 10 tasks hit the
cache; deleting the 301 output files and rerunning restored them
byte-identically. The demo uses 7 840 ms / 6 760 ms / 23 ms, shows "same
packages as your build (10)" and "wireit cache off for a fair comparison".
Details, including the earlier false 2.43 s cold run caused by wireit's cache,
are in [bench/BIGREPOS.md](../../bench/BIGREPOS.md).

Reproduce:

```sh
cp -cR ~/Downloads/systo-testdata/big2/react-router "$TMPDIR/rr-copy"
cd "$TMPDIR/rr-copy" && nice -n 19 pnpm install --frozen-lockfile
nice -n 19 <systo> init --print-scope
nice -n 19 <systo> init --snapshot before.json
WIREIT_CACHE=none nice -n 19 pnpm run build
nice -n 19 <systo> init --snapshot after.json
nice -n 19 <systo> init --print --before before.json --after after.json > cfg.json
find . -name .wireit -type d -prune -exec rm -rf {} +
WIREIT_CACHE=none nice -n 19 <systo> run build --config cfg.json --cache-dir "$TMPDIR/rr-cache" --filter='./packages/**/*'
WIREIT_CACHE=none nice -n 19 hyperfine -N --warmup 1 --runs 5 \
  "<systo> run build --config cfg.json --cache-dir $TMPDIR/rr-cache --filter='./packages/**/*'"
```

The earlier dry-run demo state still exists: `--demo result-public` shows a
cal.com dry-run comparison (commit `f54cedca20f5`, 113 packages, 115 tasks):
`turbo run build --dry=json` 365.8 ± 51.9 ms vs `systo run build --dry=json`
383.2 ± 48.6 ms (+4.8 %, within the app's ±5 % band).

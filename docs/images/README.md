# Images

- `systo-compare-empty.png`, `systo-compare-result.png`: Compare app demo states
  (`--demo empty`, `--demo result-public`), rendered with `--headless-render --frames 30`
  and scaled to 1400 px wide.
- `systo-hero.gif`: `empty → repo → running → result-public`, each held ~1.6 s with a
  0.25 s crossfade, 1200 px wide, 10 fps, 32-color palette.
- `bench.svg`: generated from `bench/RESULTS.md` by `node bench/chart.mjs`
  (deterministic; re-run it after the final benchmark run).

## What the hero result shows, and how it was measured

The result frame is `--demo result-public`: a real dry-run comparison on **cal.com**
(cal.com commit `f54cedca20f5`, 113 packages, 115 tasks; both plans list the same 115
task ids). Compare only times the **dry run** (planning: config, task graph, input
hashing); nothing is built.

Measured 2026-12-28 on an Apple M5, 16 GB RAM, macOS 27.0.1, with systo 0.1.0 and
Turborepo 2.11.17, in a `cp -cR` copy of the repo under the temp dir (repo scripts never
ran). `nice -n 19 hyperfine -N --warmup 2 --runs 10`, run from the repo root:

| command | mean ± stddev | min … max |
|---|---|---|
| `turbo run build --dry=json` | 365.8 ± 51.9 ms | 284.3 … 437.5 ms |
| `systo run build --dry=json --cache-dir=<temp>` | 383.2 ± 48.6 ms | 299.2 … 469.9 ms |

That is +4.8 %, inside the app's ±5 % band, so the hero says **about the same** and the
demo uses the rounded means 366 ms and 383 ms. A first identical run gave 365.1 ± 50.4 ms
vs 387.8 ± 68.0 ms (+6.2 %); the numbers are close to noise on this repo.

Reproduce:

```sh
cp -cR ~/Downloads/systo-testdata/cal.com/repo "$TMPDIR/cal-copy"
cd "$TMPDIR/cal-copy"
nice -n 19 hyperfine -N --warmup 2 --runs 10 \
  --command-name 'turbo run build --dry=json' "<turbo 2.11.17> run build --dry=json" \
  --command-name 'systo run build --dry=json' "<systo> run build --dry=json --cache-dir=$TMPDIR/cal-cache"
```

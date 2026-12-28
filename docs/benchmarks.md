# Benchmarks

systo is measured against **Turborepo 2.11.17** on public monorepos. The
benchmark is scripted and reproducible, and it includes the cases where systo
loses. The raw generated output of the last run is in
[bench/RESULTS.md](../bench/RESULTS.md); this page explains it and presents
the same numbers.

Current snapshot: run on 2026-12-28. Numbers will change as both projects
evolve.

## What is measured

Both tools run in the same copy of a repository, under `nice -n 19`, one at a
time. Turbo is invoked as its native platform binary
(`@turbo/darwin-arm64/bin/turbo` from the pinned 2.11.17 install), not through
the `turbo` npm Node wrapper, so Node startup is excluded from both time and
memory. Times are hyperfine mean ± stddev over 5 runs (3 cold runs); lower is
better. Speedup compares systo to Turborepo on the same repo and metric. Rows
where systo is slower are kept and marked as losses.

- **Dry run** (`run build --dry=json`): config parsing, workspace discovery,
  task graph and input hashing on the repository's real `turbo.json`. No tasks
  execute.
- **Cold run**: clears both cache directories before each run and runs a
  trivial cached task `__bench` with every task missing. This includes systo's
  post-run input re-hash before storing a cache entry (the cache store guard).
- **Fully cached run**: runs `__bench` with every task cached.
- **One-file change**: appends one line to one input file before each run;
  one package misses and all others hit.
- **Peak memory**: maximum RSS reported by `/usr/bin/time -l` ("peak memory
  footprint") for one run.
- **Binary and install size**: disk usage of the executable and install tree.

To measure runner and cache replay overhead rather than missing dependencies,
a trivial cached task `__bench` (`"true"`) is added to every workspace package
and the root `turbo.json`. `true` runs through the package manager exactly as
a real script would. Real builds also spend time in the scripts, which both
tools invoke through the package manager.

Both tools see the same normalization in the copy: `packageManager` fields are
set to the installed pnpm so corepack and network access are not needed; for
`documenso` a `pnpm-workspace.yaml` is added from `package.json` workspaces;
for `turborepo` the root `turbo.json` is reduced to `build` + `__bench`, nested
package `turbo.json` and `turbo.lock` are removed (the managed setup invokes
cargo, and the `command` key is unsupported).

### Repositories

| Repository | Packages | Notes |
|---|---|---|
| create-t3-turbo | 13 | pnpm workspace |
| langfuse | 14 | pnpm workspace |
| documenso | 16 | added `pnpm-workspace.yaml` |
| ui | 6 | pnpm workspace |
| monorepo-benchmarks | 110 | large workspace |
| next.js | n/a | sparse checkout with 4 files; only dry run is meaningful |
| turborepo | 19 | root config reduced to `build` + `__bench` |
| nuxt | 76 | pnpm workspace |
| astro | 619 | wide workspace including examples and fixtures |
| prisma | 137 | pnpm workspace |
| n8n | 129 | pnpm workspace |

## Versions and machine

| | |
|---|---|
| systo | 0.1.0 (commit b53a30f) |
| Turborepo | 2.11.17 (native binary) |
| Blood | blood 0.0.25 (store vintage #e480e909) |
| Node | v26.7.0 |
| pnpm | 10.4.1 |
| hyperfine | hyperfine 2.0.0 |
| Machine | Apple M5, 16 GB RAM, macOS 27.0.1 (27.0.0) |

Hardware and OS note: record your machine and OS here when you re-run the
benchmark. Results are single-machine; absolute milliseconds are not
comparable across machines, the systo-vs-turbo ratio on the same machine is.

## Timings (ms)

### create-t3-turbo (13 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 10.0 ± 0.1 | 16.4 ± 0.6 | 1.64x faster |
| cold run | 446 ± 23.7 | 366 ± 2.8 | 1.22x slower (loss) |
| fully cached run | 14.6 ± 0.4 | 14.9 ± 0.1 | 1.02x faster |
| one-file change | 153 ± 1.7 | 137 ± 2.1 | 1.11x slower (loss) |

### langfuse (14 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 225 ± 0.9 | 250 ± 1.7 | 1.11x faster |
| cold run | 1050 ± 18.9 | 1217 ± 4.7 | 1.16x faster |
| fully cached run | 215 ± 1.7 | 342 ± 68.2 | 1.59x faster |
| one-file change | 494 ± 80.6 | 938 ± 92.3 | 1.90x faster |

### documenso (16 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 106 ± 2.4 | 97.4 ± 9.2 | 1.09x slower (loss) |
| cold run | 631 ± 22.1 | 686 ± 9.4 | 1.09x faster |
| fully cached run | 107 ± 2.7 | 116 ± 8.7 | 1.08x faster |
| one-file change | 284 ± 16.5 | 517 ± 25.0 | 1.82x faster |

### ui (6 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 98.5 ± 1.7 | 140 ± 1.1 | 1.43x faster |
| cold run | 516 ± 4.7 | 672 ± 5.8 | 1.30x faster |
| fully cached run | 101 ± 1.9 | 195 ± 28.1 | 1.93x faster |
| one-file change | 440 ± 47.8 | 539 ± 47.5 | 1.23x faster |

### monorepo-benchmarks (110 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 2961 ± 23.0 | 3255 ± 24.4 | 1.10x faster |
| cold run | 6267 ± 94.2 | 7210 ± 58.3 | 1.15x faster |
| fully cached run | 3015 ± 62.7 | 3886 ± 158 | 1.29x faster |
| one-file change | 3198 ± 28.5 | 6009 ± 385 | 1.88x faster |

### next.js

Execution metrics skipped: no workspace packages are present in this checkout.

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 68.4 ± 0.1 | 52.4 ± 1.0 | 1.30x slower (loss) |

### turborepo (19 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 154 ± 1.1 | 194 ± 1.2 | 1.26x faster |
| cold run | 840 ± 49.6 | 1381 ± 66.1 | 1.64x faster |
| fully cached run | 159 ± 0.6 | 354 ± 95.6 | 2.22x faster |
| one-file change | 396 ± 33.2 | 1114 ± 99.4 | 2.82x faster |

### nuxt (76 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 112 ± 34.9 | 97.3 ± 36.3 | 1.15x slower (loss) |
| cold run | 3078 ± 9.0 | 2726 ± 5.5 | 1.13x slower (loss) |
| fully cached run | 92.2 ± 1.2 | 115 ± 15.9 | 1.24x faster |
| one-file change | 283 ± 9.3 | 288 ± 6.0 | 1.02x faster |

### astro (619 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 461 ± 2.2 | 646 ± 19.0 | 1.40x faster |
| cold run | 15562 ± 122 | 13952 ± 48.6 | 1.12x slower (loss) |
| fully cached run | 701 ± 3.9 | 393 ± 3.2 | 1.78x slower (loss) |
| one-file change | 15898 ± 253 | 13853 ± 115 | 1.15x slower (loss) |

### prisma (137 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 274 ± 1.1 | 388 ± 12.7 | 1.42x faster |
| cold run | 4017 ± 17.7 | 3906 ± 99.9 | 1.03x slower (loss) |
| fully cached run | 538 ± 2.1 | 478 ± 5.3 | 1.13x slower (loss) |
| one-file change | 827 ± 88.0 | 1887 ± 7.0 | 2.28x faster |

### n8n (129 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 1279 ± 9.4 | 1221 ± 20.8 | 1.05x slower (loss) |
| cold run | 5026 ± 29.6 | 5712 ± 71.0 | 1.14x faster |
| fully cached run | 1338 ± 6.3 | 1290 ± 19.6 | 1.04x slower (loss) |
| one-file change | 1656 ± 103 | 3849 ± 42.2 | 2.32x faster |

## Peak memory (MiB)

- **create-t3-turbo**: dry run: systo 6.2 vs turbo 37.8; cached run: systo 7.1 vs
  turbo 34.9.
- **langfuse**: dry run: systo 33.8 vs turbo 66.5; cached run: systo 28.6 vs
  turbo 57.7.
- **documenso**: dry run: systo 10.2 vs turbo 37.2; cached run: systo 8.7 vs
  turbo 30.1.
- **ui**: dry run: systo 17.8 vs turbo 56.6; cached run: systo 18.6 vs turbo
  49.0.
- **monorepo-benchmarks**: dry run: systo 155.8 vs turbo 97.6; cached run: systo
  153.8 vs turbo 99.8. (systo higher)
- **next.js**: dry run: systo 57.1 vs turbo 76.0.
- **turborepo**: dry run: systo 15.8 vs turbo 55.8; cached run: systo 16.5 vs
  turbo 55.8.
- **nuxt**: dry run: systo 11.0 vs turbo 55.8; cached run: systo 11.4 vs turbo
  52.8.
- **astro**: dry run: systo 28.2 vs turbo 121.2; cached run: systo 26.9 vs turbo
  80.6.
- **prisma**: dry run: systo 22.3 vs turbo 81.5; cached run: systo 35.9 vs turbo
  72.8.
- **n8n**: dry run: systo 80.1 vs turbo 103.5; cached run: systo 82.8 vs turbo
  101.0.

## Binary and install size (KiB, disk usage)

| | systo | turbo |
|---|---|---|
| Executable | 3294 | 53873 (native binary; 1204 B node wrapper) |
| Install tree | 3296 (install.sh bin only) | 54948 (turbo + platform npm packages) |
| Installer / wrapper | 4447 B install.sh | 1204 B .bin/turbo |

## How to reproduce

Prerequisites:

- macOS on Apple silicon (the harness uses `/usr/bin/time -l` and the
  `@turbo/darwin-arm64` package from the pinned install)
- Blood 0.0.25 (`blood` on `PATH`; see `.blood-version`)
- Node.js, pnpm and [hyperfine](https://github.com/sharkdp/hyperfine)
- The eleven public repositories above, cloned read-only into one data
  directory (default under `~/Downloads`, override with `SYSTO_BENCH_DATA`);
  each repository is read from `<data>/<name>/repo`, `<data>/<name>`,
  `<data>/big/<name>` or `<data>/big2/<name>`. The script copies each into
  `bench/.work` (override with `SYSTO_BENCH_WORK`) and never modifies the
  originals.

Run:

```sh
sh bench/run.sh
```

The script builds `out/systo`, installs the pinned `turbo` in `parity/` if
needed, and rewrites `bench/RESULTS.md`. Options via environment variables:

```sh
SYSTO_BENCH_DATA=/path/to/repos sh bench/run.sh
SYSTO_BENCH_WORK=/path/to/work sh bench/run.sh
SYSTO_BENCH_RUNS=5 SYSTO_BENCH_COLD_RUNS=3 sh bench/run.sh
```

## Limits

- `next.js` is a sparse checkout with 4 files, so only the dry-run numbers are
  meaningful; it is kept for completeness.
- The synthetic `__bench` task measures the runner itself. Real builds also
  spend time in the scripts, which both tools invoke through the package
  manager.
- Cold runs include systo's post-run input re-hash before a cache entry is
  stored; on large workspaces this adds to the cold-run time shown above.
- These are single-machine results; use `sh bench/run.sh` to reproduce on
  your machine.

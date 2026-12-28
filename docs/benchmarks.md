# Benchmarks

systo is measured against **Turborepo 2.11.17** on public monorepos. The
benchmark is scripted and reproducible, and it includes the cases where systo
loses. The raw generated output of the last run is in
[bench/RESULTS.md](../bench/RESULTS.md); this page explains it and presents
the same numbers.

Current snapshot: run on 2026-12-28. Numbers will change as both projects
evolve.

<picture><source media="(prefers-color-scheme: dark)" srcset="images/bench-dark.svg"><img alt="Cached runs: systo vs Turborepo on 10 public repos, for nothing changed and one file changed; lower is better, losses labelled" src="images/bench-light.svg"></picture>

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
| systo | 0.1.0 (commit c9f6ad0) |
| Turborepo | 2.11.17 |
| Blood | blood 0.0.25 (store vintage #e480e909) |
| Node | v26.7.0 |
| pnpm | 10.4.1 |
| hyperfine | hyperfine 2.0.0 |
| Machine | Apple M5, 16 GB RAM, macOS 27.0.1 (27.0.0) |

Benchmarks invoke the native Turbo platform binary directly
(`@turbo/darwin-arm64/bin/turbo` from the pinned 2.11.17 install), not the
`turbo` npm Node wrapper, so Node startup is excluded from both time and
memory. All builds and timed runs use `nice -n 19`, one at a time. Times are
hyperfine mean ± stddev over 5 runs (3 cold runs); lower is better.
Speedup compares systo to Turbo on the same repo and metric; rows where systo is
slower are kept and marked as losses.

## Method

Public monorepos are cloned read-only into one local data directory
(default under `~/Downloads`, override with `SYSTO_BENCH_DATA`); the script
copies each into `bench/.work` and never edits the originals.
Both tools run in the same copy with the same normalization:

* `packageManager` fields are set to the installed pnpm (10.4.1) so
  neither tool needs corepack or network access.
* A trivial cached task `__bench` (`"true"`) is added to every workspace
  package and root `turbo.json` so cached and one-file-change runs measure
  runner overhead and cache replay, not missing npm dependencies. `true` is
  invoked through the package manager exactly as a real script would be.
* `dry` is `run build --dry=json` on the repository's real `turbo.json` and
  measures config parsing, workspace discovery, task graph and input hashing
  (no tasks execute).
* `cold` clears both cache directories before each run and runs `__bench`
  with every task missing.
* `cached` runs `__bench` with every task cached.
* `one-file change` appends one line to one input file before each run; one
  package misses, all others hit.
* Peak memory is the maximum RSS reported by `/usr/bin/time -l` ("peak memory
  footprint") for one run.

Repository notes:

* **create-t3-turbo**: packageManager normalized to pnpm@10.4.1 in 1 package.json files (no corepack/network).
* **langfuse**: packageManager normalized to pnpm@10.4.1 in 1 package.json files (no corepack/network).
* **documenso**: added pnpm-workspace.yaml from package.json workspaces so both tools use pnpm in the copy.
* **documenso**: packageManager normalized to pnpm@10.4.1 in 1 package.json files (no corepack/network).
* **ui**: packageManager normalized to pnpm@10.4.1 in 7 package.json files (no corepack/network).
* **monorepo-benchmarks**: packageManager normalized to pnpm@10.4.1 in 1 package.json files (no corepack/network).
* **next.js**: no workspace packages are present in this checkout.
* **next.js**: packageManager normalized to pnpm@10.4.1 in 1 package.json files (no corepack/network).
* **next.js**: execution benchmarks skipped: no workspace packages in this sparse checkout.
* **turborepo**: root turbo.json reduced to build+__bench; nested package turbo.json and turbo.lock removed (managed setup invokes cargo, `command` key unsupported).
* **turborepo**: packageManager normalized to pnpm@10.4.1 in 262 package.json files (no corepack/network).
* **nuxt**: packageManager normalized to pnpm@10.4.1 in 1 package.json files (no corepack/network).
* **astro**: packageManager normalized to pnpm@10.4.1 in 1 package.json files (no corepack/network).
* **prisma**: packageManager normalized to pnpm@10.4.1 in 1 package.json files (no corepack/network).
* **n8n**: packageManager normalized to pnpm@10.4.1 in 2 package.json files (no corepack/network).

## Timings (ms)

### create-t3-turbo (13 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 8.3 ± 0.1 | 17.1 ± 0.6 | 2.07x faster |
| cold run | 438 ± 16.7 | 367 ± 7.1 | 1.19x slower (loss) |
| fully cached run | 10.3 ± 0.3 | 15.9 ± 0.1 | 1.54x faster |
| one-file change | 145 ± 1.8 | 139 ± 1.0 | 1.04x slower (loss) |

### langfuse (14 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 129 ± 2.4 | 259 ± 1.7 | 2.00x faster |
| cold run | 877 ± 6.6 | 1232 ± 2.1 | 1.40x faster |
| fully cached run | 117 ± 1.0 | 359 ± 56.7 | 3.06x faster |
| one-file change | 268 ± 6.4 | 959 ± 98.5 | 3.58x faster |

### documenso (16 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 75.4 ± 34.6 | 103 ± 4.3 | 1.37x faster |
| cold run | 627 ± 6.9 | 697 ± 8.7 | 1.11x faster |
| fully cached run | 49.7 ± 1.7 | 109 ± 15.0 | 2.19x faster |
| one-file change | 187 ± 3.5 | 517 ± 27.6 | 2.77x faster |

### ui (6 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 42.2 ± 0.5 | 208 ± 72.7 | 4.92x faster |
| cold run | 432 ± 9.5 | 688 ± 13.1 | 1.59x faster |
| fully cached run | 44.8 ± 0.4 | 212 ± 33.7 | 4.72x faster |
| one-file change | 190 ± 3.5 | 552 ± 49.9 | 2.90x faster |

### monorepo-benchmarks (110 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 1134 ± 68.4 | 3278 ± 29.5 | 2.89x faster |
| cold run | 6091 ± 31.9 | 7443 ± 61.8 | 1.22x faster |
| fully cached run | 1084 ± 3.6 | 3832 ± 128 | 3.53x faster |
| one-file change | 1307 ± 23.0 | 6195 ± 389 | 4.74x faster |

### next.js

Execution metrics skipped: no workspace packages are present in this checkout.

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 74.3 ± 0.4 | 53.5 ± 1.0 | 1.39x slower (loss) |

### turborepo (19 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 103 ± 2.1 | 203 ± 6.1 | 1.98x faster |
| cold run | 813 ± 8.7 | 1361 ± 4.5 | 1.67x faster |
| fully cached run | 105 ± 0.3 | 259 ± 19.9 | 2.46x faster |
| one-file change | 264 ± 11.4 | 1009 ± 76.3 | 3.83x faster |

### nuxt (76 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 47.0 ± 0.4 | 83.9 ± 0.8 | 1.78x faster |
| cold run | 3132 ± 57.6 | 2799 ± 25.9 | 1.12x slower (loss) |
| fully cached run | 52.7 ± 0.6 | 119 ± 14.5 | 2.25x faster |
| one-file change | 188 ± 4.1 | 302 ± 5.2 | 1.60x faster |

### astro (619 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 321 ± 2.2 | 706 ± 31.1 | 2.20x faster |
| cold run | 15586 ± 138 | 14027 ± 60.7 | 1.11x slower (loss) |
| fully cached run | 449 ± 11.3 | 412 ± 1.3 | 1.09x slower (loss) |
| one-file change | 15786 ± 144 | 13954 ± 118 | 1.13x slower (loss) |

### prisma (137 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 246 ± 6.4 | 402 ± 8.0 | 1.64x faster |
| cold run | 4096 ± 60.2 | 4082 ± 174 | 1.00x slower (loss) |
| fully cached run | 345 ± 9.0 | 492 ± 10.6 | 1.43x faster |
| one-file change | 496 ± 14.3 | 1919 ± 11.0 | 3.87x faster |

### n8n (129 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 510 ± 14.6 | 1237 ± 9.1 | 2.42x faster |
| cold run | 4805 ± 113 | 5786 ± 36.7 | 1.20x faster |
| fully cached run | 530 ± 1.9 | 1291 ± 19.8 | 2.44x faster |
| one-file change | 711 ± 22.0 | 3890 ± 47.0 | 5.47x faster |

## Peak memory (MiB)
* **create-t3-turbo**: dry run: systo 5.8 vs turbo 37.0; cached run: systo 7.0 vs turbo 34.4.
* **langfuse**: dry run: systo 36.9 vs turbo 68.7; cached run: systo 34.9 vs turbo 57.7.
* **documenso**: dry run: systo 11.5 vs turbo 35.7; cached run: systo 11.3 vs turbo 30.6.
* **ui**: dry run: systo 19.1 vs turbo 56.8; cached run: systo 22.3 vs turbo 50.8.
* **monorepo-benchmarks**: dry run: systo 191.5 vs turbo 97.4; cached run: systo 191.8 vs turbo 94.2.
* **next.js**: dry run: systo 54.3 vs turbo 67.5.
* **turborepo**: dry run: systo 16.7 vs turbo 54.1; cached run: systo 18.0 vs turbo 53.1.
* **nuxt**: dry run: systo 12.3 vs turbo 56.3; cached run: systo 13.0 vs turbo 51.4.
* **astro**: dry run: systo 30.8 vs turbo 132.2; cached run: systo 33.0 vs turbo 82.9.
* **prisma**: dry run: systo 25.8 vs turbo 78.5; cached run: systo 47.0 vs turbo 74.5.
* **n8n**: dry run: systo 94.7 vs turbo 108.3; cached run: systo 96.7 vs turbo 100.2.

## Binary and install size (KiB, disk usage)

| | systo | turbo |
|---|---|---|
| Executable | 3327 | 53873 (native binary; 1156 B node wrapper) |
| Install tree | 3328 (install.sh bin only) | 54948 (turbo + platform npm packages) |
| Installer / wrapper | 4447 B install.sh | 1156 B .bin/turbo |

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

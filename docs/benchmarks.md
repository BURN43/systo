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
time. Times are hyperfine mean ± stddev over 5 runs (3 cold runs); lower is
better. Speedup compares systo to Turborepo on the same repo and metric. Rows
where systo is slower are kept and marked as losses.

- **Dry run** (`run build --dry=json`): config parsing, workspace discovery,
  task graph and input hashing on the repository's real `turbo.json`. No tasks
  execute.
- **Cold run**: clears both cache directories before each run and runs a
  trivial cached task `__bench` with every task missing.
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

## Versions and machine

| | |
|---|---|
| systo | 0.1.0 (commit 0d4a8eb) |
| Turborepo | 2.11.17 |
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
| hashing / graph (dry run) | 9.7 ± 0.1 | 49.4 ± 2.2 | 5.10x faster |
| cold run | 430 ± 6.2 | 412 ± 5.4 | 1.04x slower (loss) |
| fully cached run | 10.6 ± 0.1 | 47.0 ± 2.0 | 4.43x faster |
| one-file change | 146 ± 1.7 | 171 ± 1.8 | 1.17x faster |

### langfuse (14 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 207 ± 1.0 | 275 ± 1.4 | 1.33x faster |
| cold run | 721 ± 10.2 | 1175 ± 15.8 | 1.63x faster |
| fully cached run | 195 ± 0.7 | 393 ± 69.1 | 2.02x faster |
| one-file change | 411 ± 47.1 | 967 ± 78.7 | 2.35x faster |

### documenso (16 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 103 ± 1.7 | 127 ± 5.4 | 1.23x faster |
| cold run | 610 ± 11.6 | 769 ± 30.4 | 1.26x faster |
| fully cached run | 102 ± 1.7 | 152 ± 12.4 | 1.49x faster |
| one-file change | 247 ± 7.0 | 560 ± 19.2 | 2.27x faster |

### ui (6 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 92.8 ± 2.0 | 169 ± 1.4 | 1.82x faster |
| cold run | 380 ± 11.4 | 665 ± 11.3 | 1.75x faster |
| fully cached run | 92.7 ± 2.1 | 231 ± 23.9 | 2.49x faster |
| one-file change | 277 ± 28.1 | 572 ± 44.1 | 2.07x faster |

### monorepo-benchmarks (110 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 2322 ± 11.7 | 2529 ± 64.8 | 1.09x faster |
| cold run | 5168 ± 71.8 | 8412 ± 614 | 1.63x faster |
| fully cached run | 2352 ± 27.0 | 2951 ± 64.4 | 1.25x faster |
| one-file change | 2507 ± 62.8 | 5293 ± 260 | 2.11x faster |

### next.js

Execution metrics skipped: no workspace packages are present in this checkout.

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 74.2 ± 0.6 | 89.8 ± 1.7 | 1.21x faster |

### turborepo (19 packages)

| Metric | systo | turbo 2.11.17 | systo vs turbo |
|---|---|---|---|
| hashing / graph (dry run) | 159 ± 1.7 | 228 ± 8.6 | 1.43x faster |
| cold run | 837 ± 17.5 | 1572 ± 35.3 | 1.88x faster |
| fully cached run | 159 ± 0.4 | 284 ± 49.2 | 1.78x faster |
| one-file change | 345 ± 21.0 | 1011 ± 57.7 | 2.93x faster |

## Peak memory (MiB)

- **create-t3-turbo**: dry run: systo 6.4 vs turbo 13.8; cached run: systo 6.8 vs
  turbo 13.9.
- **langfuse**: dry run: systo 31.2 vs turbo 13.8; cached run: systo 26.5 vs
  turbo 13.8. (systo higher)
- **documenso**: dry run: systo 9.7 vs turbo 13.9; cached run: systo 8.3 vs
  turbo 13.8.
- **ui**: dry run: systo 16.6 vs turbo 13.9; cached run: systo 16.9 vs turbo
  13.8. (systo higher)
- **monorepo-benchmarks**: dry run: systo 146.8 vs turbo 13.9; cached run: systo
  147.1 vs turbo 13.9. (systo higher)
- **next.js**: dry run: systo 52.9 vs turbo 13.9. (systo higher)
- **turborepo**: dry run: systo 15.9 vs turbo 13.9; cached run: systo 15.7 vs
  turbo 14.0. (systo higher)

## Binary and install size (KiB, disk usage)

| | systo | turbo |
|---|---|---|
| Executable | 1886 | 53873 (native binary; 1196 B node wrapper) |
| Install tree | 1888 (install.sh bin only) | 54948 (turbo + platform npm packages) |
| Installer / wrapper | 4421 B install.sh | 1196 B .bin/turbo |

## How to reproduce

Prerequisites:

- macOS on Apple silicon (the harness uses `/usr/bin/time -l` and the
  `@turbo/darwin-arm64` package from the pinned install)
- Blood 0.0.25 (`blood` on `PATH`; see `.blood-version`)
- Node.js, pnpm and [hyperfine](https://github.com/sharkdp/hyperfine)
- The seven public repositories above, cloned read-only into one data
  directory (default under `~/Downloads`, override with `SYSTO_BENCH_DATA`); each repository is
  read from `<data>/<name>` (or `<data>/<name>/repo` or `<data>/big/<name>`).
  The script copies each into `bench/.work` and never modifies the originals.

Run:

```sh
sh bench/run.sh
```

The script builds `out/systo`, installs the pinned `turbo` in `parity/` if
needed, and rewrites `bench/RESULTS.md`. Options via environment variables:

```sh
SYSTO_BENCH_DATA=/path/to/repos sh bench/run.sh
SYSTO_BENCH_RUNS=5 SYSTO_BENCH_COLD_RUNS=3 sh bench/run.sh
```

## Limits

- `next.js` is a sparse checkout with 4 files, so only the dry-run numbers are
  meaningful; it is kept for completeness.
- The synthetic `__bench` task measures the runner itself. Real builds also
  spend time in the scripts, which both tools invoke through the package
  manager.
- These are single-machine results; use `sh bench/run.sh` to reproduce on
  your machine.

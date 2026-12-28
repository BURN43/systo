# Blood workspace benchmark: `blood test` vs systo

systo 0.1.0-beta.2 (commit `68a8492`) on macOS arm64 (Darwin 27.0.1, Apple M5,
10 cores, 16 GB), 2026-12-28, Blood 0.0.25 default, `hyperfine` 2.0.0, Node
v26.7.0. Built with `blood build systo.main -o out/systo`. Reproduce with:

```sh
sh bench/blood.sh
```

It reads local copies from `~/Downloads/systo-testdata/blood`
(`SYSTO_BLOOD_DATA`), works in fresh `cp -cR` copies under `bench/.work/blood`
(`SYSTO_BLOOD_WORK`), never touches the originals, and runs every build and
timed command under `nice -n 19`, one repo at a time. Cold runs use a fresh copy
path so Blood's checkout store is cold too; `blood pkg fetch` runs before the
first `blood test` (untimed) when the repo has `package.lock`. Warm runs reuse
that copy. systo cold runs start with no `.systo` directory and run their own
`blood pkg fetch` on a miss. Runs shorter than a second use `hyperfine -N`
(5 runs, mean ± sd); longer runs are 3 timed runs (mean and min–max range).
`flowscope` cold runs are n=1: one cold run takes 6–8 minutes, so three timed
runs per cold scenario would take hours; its warm, cached and one-file runs are
n=3 or hyperfine. The one-file change appends a comment line to the edited file
and repeats that on the same warm copy with a new marker for each run.

Repos and commits (read-only originals):

| Repo | Commit | Notes |
|---|---|---|
| Mail-0/BloodUI | `8e129c536e8def87f799469c1e4cc00bcd188736` | 3 members, 186 tests |
| anomalyco/blood-web | `0cad9e775519704e4b986a0b9c8a15ffa6078bd4` | 12 members, 77 tests |
| pondpilot/flowscope | `b309018a3af5d5b522c55cadb272ca343d6b827a` | 2 Blood members (5926 tests) + 3 JS workspace packages; `BLOOD_TOOLCHAIN=0.0.23` (installed with `blood toolchain install 0.0.23`), run with `--filter=// --filter=flowscope --filter=flowscope_cli` (`//` keeps the root `check`/`lint` tasks) because the JS packages have no `node_modules`/yarn here |

## Results

### BloodUI (3 members, 186 tests)

| Metric | Time |
|---|---|
| `blood test` — cold Blood store (fresh copy + `blood pkg fetch`) | 10.97 s (range 10.86 s–11.03 s, n=3) |
| `blood test` — warm Blood store | 3.97 s (range 3.91 s–4.03 s, n=3) |
| `blood test` — one-file change | 4.23 s (range 4.18 s–4.30 s, n=3) |
| `systo run test` — cold (fresh `.systo` cache) | 10.93 s (range 10.80 s–11.05 s, n=3) |
| `systo run test` — cached (nothing changed) | 8.8 ms ± 0.3 ms (hyperfine -N, 5 runs) |
| `systo run test` — one-file change | 4.43 s (range 4.42 s–4.44 s, n=3) |
| `systo run check lint test` — cold | 14.45 s (range 14.32 s–14.63 s, n=3) |
| `systo run check lint test` — cached | 9.1 ms ± 0.2 ms (hyperfine -N, 5 runs) |
| `systo run check lint test` — one-file change | 4.59 s (range 4.47 s–4.71 s, n=3) |
| `blood check && blood lint && blood test` — cold Blood store | 14.09 s (range 13.87 s–14.22 s, n=3) |
| `blood check && blood lint && blood test` — warm Blood store | 4.20 s (range 4.18 s–4.21 s, n=3) |
| `blood check && blood lint && blood test` — one-file change | 4.97 s (range 4.92 s–5.02 s, n=3) |

- Test counts: root `blood test` picked 186; systo per member `bloodui.cli`=9 + `bloodui`=174 + `bloodui.c_abi`=3 = 186.
- Cached: every task replayed its logs (3 tasks), same picked counts.
- One-file change: `cli/main.blood` (`bloodui.cli`); systo re-ran `bloodui#test`, `bloodui.c_abi#test`, `bloodui.cli#test`; nothing stayed cached.
- Extra re-runs beyond the changed member + its dependents: `bloodui#test`, `bloodui.c_abi#test` — the root member `.` hashes every file under the repo, including nested members, so a leaf change over-invalidates it (safe misses, not a wrong cache hit; see Findings).
- Systo one-file change (4.43 s) is about the same as `blood test` (4.23 s); with the overlap it loses the cache advantage for leaf edits. `check lint test` one-file change is 4.59 s vs 4.97 s for Blood.
- `systo run check lint test` cached replayed 5 tasks; one-file change re-ran `//#check`, `//#lint`, `bloodui#test`, `bloodui.c_abi#test`, `bloodui.cli#test`.

### blood-web (12 members, 77 tests)

| Metric | Time |
|---|---|
| `blood test` — cold Blood store (fresh copy + `blood pkg fetch`) | 5.64 s (range 5.55 s–5.71 s, n=3) |
| `blood test` — warm Blood store | 381 ms (range 321 ms–462 ms, n=3) |
| `blood test` — one-file change | 387 ms (range 284 ms–556 ms, n=3) |
| `systo run test` — cold (fresh `.systo` cache) | 5.53 s (range 5.46 s–5.66 s, n=3) |
| `systo run test` — cached (nothing changed) | 14.5 ms ± 0.8 ms (hyperfine -N, 5 runs) |
| `systo run test` — one-file change | 217 ms (range 187 ms–276 ms, n=3) |
| `systo run check lint test` — cold | 5.96 s (range 5.85 s–6.12 s, n=3) |
| `systo run check lint test` — cached | 15.6 ms ± 0.8 ms (hyperfine -N, 5 runs) |
| `systo run check lint test` — one-file change | 257 ms (range 252 ms–267 ms, n=3) |
| `blood check && blood lint && blood test` — cold Blood store | 6.52 s (range 6.24 s–6.68 s, n=3) |
| `blood check && blood lint && blood test` — warm Blood store | 355 ms (range 280 ms–486 ms, n=3) |
| `blood check && blood lint && blood test` — one-file change | 530 ms (range 456 ms–673 ms, n=3) |

- Test counts: root `blood test` picked 77; systo per member `web`=49 + `blood_lang_worker`=7 + `todo`=1 + `crud`=11 + `web_build`=9 = 77.
- Cached: every task replayed its logs (12 tasks), same picked counts.
- One-file change: `examples/blood-lang/worker/worker.blood` (`blood_lang_worker`); systo re-ran only `blood_lang_worker#test`; the other 11 tasks stayed cached. No extra re-runs.
- `check lint test` cached replayed 14 tasks; one-file change re-ran `//#check`, `//#lint`, `blood_lang_worker#test` only.
- `blood-web` has no `package.lock`, so there is no `blood pkg fetch`.

### flowscope (5 members, 5926 tests)

| Metric | Time |
|---|---|
| `blood test` — cold Blood store (fresh copy + `blood pkg fetch`) | 411.92 s (n=1) |
| `blood test` — warm Blood store | 42.62 s (range 33.51 s–60.44 s, n=3) |
| `blood test` — one-file change | 43.39 s (range 33.12 s–63.71 s, n=3) |
| `systo run test` — cold (fresh `.systo` cache) | 435.41 s (n=1) |
| `systo run test` — cached (nothing changed) | 55.0 ms ± 1.0 ms (hyperfine -N, 5 runs) |
| `systo run test` — one-file change | 5.99 s (range 5.83 s–6.11 s, n=3) |
| `systo run check lint test` — cold | 417.37 s (n=1) |
| `systo run check lint test` — cached | 60.9 ms ± 0.5 ms (hyperfine -N, 5 runs) |
| `systo run check lint test` — one-file change | 6.25 s (range 5.72 s–7.26 s, n=3) |
| `blood check && blood lint && blood test` — cold Blood store | 412.16 s (n=1) |
| `blood check && blood lint && blood test` — warm Blood store | 45.45 s (range 35.12 s–65.60 s, n=3) |
| `blood check && blood lint && blood test` — one-file change | 45.69 s (range 35.38 s–65.39 s, n=3) |

- Test counts: root `blood test` picked 5926; systo per Blood member `flowscope`=5920 + `flowscope_cli`=6 = 5926 (3 JS packages have no tests run here).
- Cold: systo is slightly slower than `blood test` (435.41 s vs 411.92 s; `check lint test` 417.37 s vs 412.16 s) because both compile the same workspace, and cold runs are noisy (an earlier exploratory cold systo run took 388.20 s). n=1 per cold row.
- Cached: both `flowscope#test` and `flowscope_cli#test` replayed their logs with the same 5920 + 6 counts (`check lint test` replayed 4 tasks).
- One-file change: `cli/args.blood` (`flowscope_cli`); systo re-ran only `flowscope_cli#test` while `flowscope#test` stayed cached; `check lint test` re-ran `//#check`, `//#lint`, `flowscope_cli#test`, with `flowscope#test` cached. Systo is ~7.2× faster than `blood test` on this change (5.99 s vs 43.39 s) because Blood re-executes 3585 tests (cached=2341) each warm run.
- `blood check` and `blood lint` output passes through; blood-web lint prints advice findings but exits 0.

## Findings and skipped repos

- **Blood workspace blocked by a member-name parsing bug (no results).** The
  local checkout of `anomalyco/blood` (commit `5428bcbc`, branch dev) is a
  sparse checkout missing members listed in `workspace.blood` (`bench/compress`,
  `apps/*`, …), so even `blood test` refuses until the copy is materialised with
  `git sparse-checkout disable`. In that full copy systo beta.2 stops with
  `systo: package "walk" is both a JS workspace package and a Blood package`:
  `pkg/git/package.blood` has a doc comment containing `Dep { name: "walk" }`
  before `Package { name: "git" }`, and systo's `string_field(src, "name")` takes
  the first `name:` anywhere in the file, naming the `git` member `walk` and
  colliding with `pkg/walk`. Minimal repro:

  ```sh
  mkdir -p a b
  printf 'Workspace { members: ["a", "b"] }\n' > workspace.blood
  printf 'Package { name: "a" }\n' > a/package.blood
  printf '/// uses Dep { name: "a" }\nPackage { name: "b" }\n' > b/package.blood
  systo run test --dry=json
  # systo: package "a" is both a JS workspace package and a Blood package
  ```

  Not papered over; the Blood workspace is excluded from the tables.
- **BloodUI leaf edit over-invalidates the root member.** The root member `.`
  hashes nested member files, so editing leaf `cli/main.blood` misses
  `bloodui#test`, its dependent `bloodui.c_abi#test` and `bloodui.cli#test`.
  Safe (no wrong hit) but loses a one-file cache win; repro is BloodUI itself.
- **llama.blood skipped (tests fail on this Mac).** Commit
  `eaa3830ba94470dd5150a4cbf22c330517ded0b6`; toolchain `0.0.22` installed with
  `blood toolchain install 0.0.22` and selected with `BLOOD_TOOLCHAIN=0.0.22`;
  `blood pkg fetch` downloads 5 dependencies. `blood test` then runs 132 tests
  but 51 fail with `bcpp.GpuError` (81 pass, exit 1), so runs are not cached and
  the cached benchmark is not meaningful.
- **v8-blood skipped (does not finish on macOS arm64; local VM is arm64 too).**
  Shallow clone of `yvescomputer/v8-blood` at
  `4ea6687dbed81d2da41e94b1e7ba8101ec476811`. `blood test --list` lists 1094
  tests in 5.6 s, but a cold `blood test --timeout 300` did not finish in 10 min
  on this Mac (killed at 600 s, ~1370 s CPU, no output). Its README targets x64
  Linux; the local Linux VM is arm64. Separately, systo does not discover a
  single-package Blood repo with only `package.blood`: `systo run test` says
  `no workspace found` (single-package detection only looks for `package.json`).

## Limits of these numbers

- Cold runs vary with disk/CPU state and here started from a cold Blood checkout
  store; workspace-machine numbers will differ. `blood test` warm is the
  comparison for the cached row; systo cold can be equal or slightly slower.
- systo does not make Blood compile or run tests faster; it replays cached
  results without invoking Blood (cached rows are process startup + log replay).
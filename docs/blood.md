# systo for Blood workspaces

One task graph and one cache for a Blood workspace: dependencies run first,
each member's own tests run in isolation, and unchanged tasks hit the cache in
~10 ms without starting Blood.

## Prerequisites and install

- **Blood 0.0.25** on `PATH` (`systo` calls `blood`; cached hits do not need it):

  ```sh
  curl -fsSL https://blood-lang.org/install.sh | sh
  export PATH="$HOME/.blood/bin:$PATH"
  blood --version   # blood 0.0.25
  ```

- **systo** v0.1.0-beta.2 or newer (beta.1 predates Blood workspace support):

  ```sh
  curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh
  # or on macOS / Linux: brew install BURN43/tap/systo
  ```

## 30-second quick start

In a Blood workspace (`workspace.blood` + `package.blood`; create one with
`blood new my-ws --workspace` and add members) there is nothing to configure:

```sh
export PATH="$HOME/.blood/bin:$PATH"
printf '.systo/\nout/\n' >> .gitignore   # cache and build outputs
systo init --print                       # show the effective built-in tasks
systo run check lint test                # check, lint and test, cached
systo run build                          # native main() entries, cached
systo run test                           # second run: cache hits, Blood not started
```

`build`, `test`, `check` and `lint` are built in. `systo.toml` overrides any
task (`[tasks.*]` or `[packages."name".tasks.*]`), adds non-Blood packages, or
sets `global_env` / `concurrency` as usual.

## GitHub Actions

```yaml
- uses: actions/checkout@v4
- name: Install Blood (pinned by .blood-version)
  run: |
    curl -fsSL https://blood-lang.org/install.sh -o /tmp/blood-install.sh
    BLOOD_VERSION="$(cat .blood-version)" sh /tmp/blood-install.sh
    echo "$HOME/.blood/bin" >> "$GITHUB_PATH"
- name: Install systo
  run: |
    curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh
    echo "$HOME/.local/bin" >> "$GITHUB_PATH"
- uses: actions/cache@v4
  with:
    path: .systo/cache
    key: systo-${{ runner.os }}-${{ github.sha }}
    restore-keys: systo-${{ runner.os }}-
- run: systo run check lint test
```

## Cheat sheet

| Command | What it does |
|---|---|
| `systo run test --dry=json` | print the task plan (tasks, hashes, inputs, cache status) as JSON; runs nothing |
| `systo run test -F app` | only member `app` (and its dependencies); `--filter=app...` adds its dependents |
| `systo run test --force` | ignore cache hits and rerun every task |
| `systo init --print` | list this workspace's effective tasks without writing a config |
| `systo run test --cache-dir=<dir>` | use another cache directory (default `.systo/cache`) |

## What systo discovers

Blood workspaces (`workspace.blood` + `package.blood`) work without a `turbo.json` or
`systo.toml`. From the workspace root:

```sh
systo run test        # each member's tests, cached
systo run build       # native main() entries, cached
systo run check       # blood check once for the workspace
systo run lint        # blood lint once for the workspace
```

`systo.toml` can still override any task (`[tasks.*]` or `[packages."name".tasks.*]`),
add non-Blood packages, or set `global_env` / `concurrency` as usual.

## What systo discovers

- Members come from `workspace.blood` (`members` globs or plain directories). Each
  member's `package.blood` supplies `name`, `entry`, `deps` and `test_deps`.
- Workspace and `.Path` dependencies between members become internal edges, so
  `^build` / `^test` order members and a dependency's change misses its dependents.
  `.Blood` / `.Git` dependencies are external and ignored for the graph.
- Default tasks:
  - `build`: for a native `main()` entry:
    `blood build <entry> -o out/<name> --slot systo-<name>-build`,
    outputs `out/<name>`. Entries that are not native `main()` programs (for
    example wasm/cdylib `.root` entries) are omitted with a stderr note instead
    of failing; set `[packages."name".tasks.build]` in `systo.toml` to give them
    their real flags, such as
    `blood build counter.root -o out/counter --emit cdylib --target wasm32-unknown-unknown --opt z`.
  - `test`: per member, over that member's own test files (`*_tests.blood`,
    `*_spec.blood`, `tests.blood`, and source files containing inline `test`
    declarations), excluding nested members. A member with no tests is a
    successful no-op (`true`).
  - `check` / `lint`: one workspace-root task each (`//#check` = `blood check`,
    `//#lint` = `blood lint`) with `--slot`. Blood has no per-package `verify`
    command, so no `verify` default is added.
- Every default Blood task runs with its own `--slot`, so concurrent Blood tasks
  in one workspace do not fight over the checkout store.
- Every default Blood task passes `BLOOD_*` through (`env = ["BLOOD_*"]`) and
  hashes their values, so `BLOOD_TOOLCHAIN`, `BLOOD_CACHE_DIR`, `BLOOD_PKG_CACHE`
  and friends reach Blood and changing one invalidates the cache.
- Before a Blood task actually runs (a cache miss, not a cache hit), if the root
  has `package.lock`, systo runs `blood pkg fetch` once for the run and reports a
  clear error if that fails. Cached runs do not call Blood at all.

## What is hashed

In addition to the normal default inputs:

- Root-level Blood files are global inputs for every task: `workspace.blood`,
  `package.blood`, `package.lock`, `.blood-version`, `blood-lint.json`.
- Member-level `package.blood`, `package.lock`, `.blood-version`,
  `blood-lint.json`, `workspace.blood` and `systo.toml` are always inputs.
- Declared outputs (including `out/<name>` and outputs declared by any task in a
  Blood workspace) are left out of default inputs even when `inputs` is unset, so
  building twice is a cache hit and a build does not invalidate tests.
- A task's hash includes its dependency hashes, env values and task definition as
  usual. `.systo/cache` is path-independent: copying a workspace (with its cache)
  to another path still hits.

## Numbers

Measured 2026-12-28 on macOS arm64 (Apple M5), systo 0.1.0-beta.2 (commit
`68a8492`), Blood 0.0.25 default, on fresh `cp -cR` copies of public repos
(cold Blood store, `blood pkg fetch` first, `nice -n 19`). Full tables,
ranges, check/lint rows and findings: [bench/BLOOD.md](../bench/BLOOD.md);
reproduce with `sh bench/blood.sh`. Chart: `images/blood-bench-light.svg` and
`images/blood-bench-dark.svg`.

| Repo | `blood test` cold | `blood test` warm | `systo run test` cold | `systo run test` cached | one-file change: blood vs systo |
|---|---|---|---|---|---|
| BloodUI (3 members, 186 tests) | 10.97 s | 3.97 s | 10.93 s | 8.8 ms ± 0.3 ms | 4.23 s vs 4.43 s |
| blood-web (12 members, 77 tests) | 5.64 s | 381 ms | 5.53 s | 14.5 ms ± 0.8 ms | 387 ms vs 217 ms |
| flowscope (5 members, 5926 tests) | 411.92 s | 42.62 s | 435.41 s | 55.0 ms ± 1.0 ms | 43.39 s vs 5.99 s |

Cold runs can be slower for systo than `blood test` (flowscope); systo's win is
the cached run (Blood is not started) and, where inputs are member-scoped, the
one-file change (flowscope 7.2× faster). On BloodUI a leaf edit of `cli/main.blood`
re-runs the root `bloodui` member too because its inputs cover nested member
files, so the one-file row is about the same as `blood test` (4.43 s vs 4.23 s).

`systo run check lint test` against `blood check && blood lint && blood test`:
BloodUI 4.59 s vs 4.97 s one-file change (cached 9.1 ms vs 4.20 s warm);
blood-web 257 ms vs 530 ms one-file change (cached 15.6 ms vs 355 ms warm);
flowscope 6.25 s vs 45.69 s one-file change (cached 60.9 ms vs 45.45 s warm;
cold 417.37 s vs 412.16 s). Flowscope check/lint/test cold rows are single runs.

Flowscope and llama.blood pin Blood 0.0.23 and 0.0.22. Install them with
`blood toolchain install 0.0.23` (and `0.0.22`) and set `BLOOD_TOOLCHAIN=0.0.23`
(and `0.0.22`); systo passes `BLOOD_*` to Blood and hashes the value, so plain
`blood test` and systo work without updating the lock. Flowscope was run with
`--filter=// --filter=flowscope --filter=flowscope_cli` to keep the Blood
members and root check/lint tasks. llama.blood runs but 51 of 132 tests fail
with `bcpp.GpuError` on this Mac, so it is not in the table. Blood's own
workspace is blocked by a member-name parsing bug (`pkg/git/package.blood` names
a `Dep { name: "walk" }` in a comment before `Package { name: "git" }`; see
bench/BLOOD.md for the minimal repro). v8-blood's cold `blood test` did not
finish in 10 min on macOS arm64 and its README targets x64 Linux.

## Limits

- systo does not compile Blood incrementally; Blood's own store still does
  incremental compilation and test verdict caching. systo adds a path-independent
  task cache over it and a single command graph.
- `build` defaults only for native `main()` entries. Wasm/cdylib targets need a
  `systo.toml` task override because `package.blood` has no flag for `--emit` /
  `--target`.
- `blood test` has no "succeed on zero tests" switch, so systo detects each
  member's test files itself; a test inside a file that matches none of Blood's
  conventions and has no inline `test` declaration is not detected. Keep tests in
  `*_tests.blood` / `*_spec.blood` / `tests.blood` or inline.
- `systo run --watch` is not supported for v2/Blood workspaces.
- Local cache only; no remote cache.
- `blood pkg fetch` runs once per non-dry run that has at least one missed Blood
  task and a root `package.lock`; if dependencies are already in Blood's global
  package cache it costs ~0.05 s, otherwise it downloads them once.

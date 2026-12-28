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

Measured 2026-12-28 on macOS arm64, Blood 0.0.25, on fresh `cp -cR` copies of
public test repos under `/tmp`-style scratch dirs (so each cold run starts with a
cold Blood store too). Machine and state vary; rerun on your machine.

| Repo | Root `blood test` cold | `systo run test` cold | `systo run test` cached |
|---|---|---|---|
| BloodUI (3 members, 186 tests) | 11.22 s | 10.76 s (174 + 9 + 3) | 9.7 ms ± 2.0 ms (hyperfine, 5 runs) |
| blood-web (12 members, 77 tests) | 6.50 s | 5.44 s (49 + 9 + 1 + 11 + 7) | 13.0 ms ± 0.9 ms (hyperfine, 5 runs) |

Same copies, warm Blood store: `blood test` at BloodUI root took 4.47 s (140 run,
46 cached) and at blood-web root 0.59 s (6 run, 71 cached). systo's cached run is
~10–13 ms because Blood is not invoked at all.

`BloodUI` build: `bloodui.cli` cold 1.73 s, second `systo run build` 0.00 s
(cache hit restores the binary); running `systo run test` after a build is still
a cache hit. `blood-web` fresh-copy cold `systo run build` took 1.01 s with 0
failures: `landing` and `blood_lang_site` (native `main`) build in parallel with
their own slots, while the seven wasm/cdylib `.root` entries are skipped with a
note instead of failing.

Dependency-change invalidation on BloodUI: after a cached run, editing a root
source file makes `bloodui#test` and its dependent `bloodui.c_abi#test` MISS,
while unrelated `bloodui.cli#test` stays HIT.

Flowscope and llama.blood were checked for graph discovery: flowscope reports
5 test tasks with `flowscope_cli#test` depending on `flowscope#test`, and
llama.blood reports 8 build/test tasks with `gate0`, `gate1` and `llama_blood_server`
depending on `bcpp`. Their `package.lock` files pin Blood 0.0.23 and 0.0.22; the
installed 0.0.25 refuses them until `blood pkg update` updates the lock, for
plain `blood test` and systo alike.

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

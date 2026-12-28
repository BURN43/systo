# systo.toml (v2 config) and Blood workspaces

`systo.toml` is the plain, language-agnostic config for any repo (Python, Go,
Rust, JS/TS, Blood, mixed). It is TOML and maps onto the same internal task
model as `turbo.json`: same graph, hashing, cache and executor.

## Which config is used

- Only `turbo.json` or `turbo.jsonc` at the repo root: the v1
  Turborepo-compatible loader, unchanged (including package `turbo.json`
  files). `turbo.jsonc` accepts comments and trailing commas. Having both
  `turbo.json` and `turbo.jsonc` is an error, as in Turborepo 2.11.17.
- Only `systo.toml` at the repo root: the v2 loader. It may be combined with
  `workspace.blood` / `package.blood` and JS workspace packages (`package.json`
  workspaces or `pnpm-workspace.yaml`).
- No `systo.toml` and no `turbo.json`/`turbo.jsonc`, but `workspace.blood`: the
  v2 loader with Blood workspace defaults (see below).
- Both a turbo config and `systo.toml` in the same directory: **error**. systo
  refuses to guess; keep one (remove `systo.toml` to use v1, remove the turbo
  config to use v2).

### Using another config file

`systo run --config FILE` (also `SYSTO_CONFIG=FILE`) reads the root config from
`FILE` instead of `<root>/turbo.json`. The repository root is still discovered
from the workspace, not from `FILE`. Precedence: an explicit `--config` wins
over `SYSTO_CONFIG`; without either, `<root>/turbo.json` (and then
`systo.toml`) is used as above. `FILE` works when `<root>/turbo.json` does not
exist, and its contents are hashed as the root `turbo.json` would be: moving the
same file to `<root>/turbo.json` gives the same task hashes.

## Single-package repositories

A repository root with a `package.json` and no workspace config
(`pnpm-workspace.yaml` or a `workspaces` field) is a single-package workspace,
matching Turborepo 2.11.17 single-package mode:

- Task ids are bare names: `build`, not `//#build` or `pkg#build`.
- `tasks.build` in `turbo.json` applies to the root package. `dependsOn`
  entries starting with `^` are accepted and ignored (there are no internal
  dependencies); a plain `build` dependency in `build` is a cycle error.
- `systo run build --filter=./` and `--filter=//` select the root package;
  filters by package name fail as in Turborepo.
- `--single-package` on a monorepo treats the root `package.json` as the only
  package, ignoring workspaces.
- src/package hash and cache work as usual (package root is the repo root).

`systo init` on a single-package repo emits the common script tasks without
`^build` dependencies (`test` depends on `build` when both exist), infers
`build` outputs from the root package's framework, and learns them from
`--snapshot`/`--observe` of the root directory. `--config` works the same way.
`systo.toml` v2 loading is not yet adapted to single-package repos; use
`turbo.json` (or `--config`).

## Repos without a task runner

For a plain pnpm, npm, yarn or bun workspace (for example one that only runs
`pnpm -r build`), `systo init` suggests a Turborepo-compatible `turbo.json`
without touching the repo:

```sh
systo init                 # writes <root>/turbo.json only if none exists
systo init --print         # prints the JSON suggestion to stdout
systo init --out FILE      # writes the suggestion elsewhere
systo init --task format   # also include a non-common script name (repeatable)
systo run build --config FILE
```

It refuses repos that already have `turbo.json`, `turbo.jsonc` or `systo.toml`
("already configured"). Workspace globs follow pnpm: a negated directory
excludes only that directory, not its children. Ambiguous workspaces are
refused with a one-line error naming the first offending `package.json` and a
fix: a package without a name (vite's fixture manifests under `__tests__`)
suggests `add "!**/__tests__/**" to pnpm-workspace.yaml` or adding a name, and
duplicate package names name both manifests and suggest renaming or excluding
one. It collects scripts from the root and every package. `build`,
`test`, `lint`, `typecheck`, `check-types`, `dev` and `start` become tasks when
present (`dev`/`start` are `cache: false, persistent: true`); other scripts are
ignored unless named with `--task`. `build` depends on `^build`; `test`,
`lint` and `typecheck` depend on `^build` (and `test` also on same-package
`build` when a package has both). `build` outputs are guessed from the
frameworks in each package's dependencies: Next.js `.next/**` +
`!.next/cache/**`, Vite/tsup/tsc/Nest `dist/**`, Remix/React Router `build/**`,
Astro `dist/**`, SvelteKit `.svelte-kit/**` + `build/**`, Nuxt `.output/**`,
Expo/React Native none. Mixed repos get the union as the default and
`pkg#build` overrides where a package differs. A repo with no matching scripts
is an error.

### Learning outputs from a real build

The action itself stays outside systo; `init` can read what a build changed:

```sh
systo init --snapshot before.json     # fingerprint every package tree
pnpm -r build                         # your normal baseline build (with consent)
systo init --snapshot after.json
systo init --print --observe before.json,after.json
# or: systo init --print --before before.json --after after.json
# or a report file: { "before": <snapshot>, "after": <snapshot> }
```

A snapshot records, per package (including `//`), path, size and mtime of the
files under the package, **including gitignored build outputs** (so `.next`,
`dist` and friends show up in the diff), skipping `node_modules`, `.git`,
`.turbo`, `.systo`, `.cache` and `.next/cache`, capped at 20 000 files per
package (`truncated: true`). The diff infers which top-level build directories
were created or changed (`dist`, `.next`, `build`, `out`, `.output`,
`.svelte-kit`, `storybook-static`, `.nuxt`), ignores cache paths
(`.next/cache`, `.turbo`, `node_modules/.cache`), and collapses them to
`dir/**` globs (`.next` also gets `!.next/cache/**`). Those become `build`
outputs: the most common set is the default and packages that differ get
`pkg#build` overrides; packages that produced nothing get `outputs: []`.
Packages without a `build` script are ignored. If observation finds no output
directories for a package that has a build script, the framework guess is used
and a warning is printed on stderr; a package whose framework is also unknown
gets `outputs: []` with a louder warning that cache hits will not restore
files. Without `--observe`, framework detection is used directly.

Files the baseline build created that are not gitignored (for example
`tsconfig.tsbuildinfo`) are added to that package's `build` outputs and
excluded from its inputs (`"inputs": ["$TURBO_DEFAULT$", "!tsconfig.tsbuildinfo"]`;
root files go to `//#build`), so they are cached and restored instead of
changing the task hash after every build. `init` also prints a note when the
repo nests another task runner (package `wireit`, `nx.json`, `lerna.json`
with `useNx`, `rush.json`, `.moon`); for wireit, set `WIREIT_CACHE=none` when
running systo so wireit's own cache cannot skip work systo decided to run.
When a root script is a filtered recursive run (for example
`pnpm run --filter="./packages/**/*" build`), `init` prints a note with the
equivalent `systo run build --filter=...`, and `systo init --print-scope`
prints `{"tasks":{"<task>":{"filters":[...],"packages":N}}}` for the Compare
app, which passes those filters to its systo runs so they build the same
packages as today's build. When `--print-scope` reports a wireit package, the
app runs today's build and both systo runs with `WIREIT_CACHE=none` and says
"wireit cache off for a fair comparison".

When the main app lives in the workspace root (for example a Shopify app with
root `build`/`lint`/`typecheck` and script-less `extensions/*`), every selected
root script also gets a root task `"//#<task>"` with the same dependencies as
the generic task and root outputs from framework inference (React Router v7
`build/**`, Next `.next/**` + `!.next/cache/**`, Vite `dist/**`, Remix
`build/**` + `public/build/**`) or from observation of the root directory.
Workspace package subdirectories, `node_modules` and ignored typegen caches
such as `.react-router/` are not treated as root outputs. Root scripts that
are recursive runners (`turbo`, `systo`, `pnpm -r`/`--recursive`/`--filter`,
`npm run … --workspaces`/`-ws`, `yarn workspaces`, `lerna`, `nx`,
`bun --filter`) are skipped with a stderr note, since they would run the
packages a second time. When a non-recursive root script exists and packages
also define that task (e.g. vuejs/core's root `node scripts/build.js` and a
playground `build`), every package `<task>` also depends on `//#<task>`
(`"dependsOn": ["^build", "//#build"]`), the root task itself has no
dependencies, and a stderr note explains the ordering. `init` verifies that
every selected non-recursive root script is covered by a `//#task` before
writing the config.

## Schema

```toml
# all top-level keys are optional
cache_dir = ".systo/cache"          # also cacheDir; --cache-dir wins
env_mode = "strict"                # strict | loose; also envMode
concurrency = 4                    # number (or string, as in turbo.json)
global_env = ["NODE_ENV"]          # hashed; also globalEnv
global_dependencies = ["go.sum"]   # files hashed into every task; also globalDependencies
global_pass_through_env = ["CI"]   # passed to tasks, not hashed; also globalPassThroughEnv

[tasks.build]
depends_on = ["^build"]            # ^task = same task in internal deps; pkg#task; task
inputs = ["src/**", "$TURBO_DEFAULT$"]
outputs = ["dist/**"]
env = ["VITE_*"]                   # hashed with their values
pass_through_env = ["CI"]          # passed, not hashed
cache = true
persistent = false
interactive = false
output_logs = "full"               # full | hash-only | new-only | errors-only | none
command = "make build"             # sh -c in the package directory

# per-package overrides (merge over the base task; listed fields win)
[packages."web".tasks.build]
command = "npm run build:web"
outputs = ["build/**"]

# packages for non-JS repos; deps also work on discovered JS/Blood packages
[packages."api"]
dir = "services/api"
deps = ["core"]

[packages."core"]
dir = "services/core"
```

- Snake_case keys are canonical; turbo's camelCase (`dependsOn`,
  `passThroughEnv`, `outputLogs`, `globalEnv`, ...) is accepted too.
- Unknown keys are errors naming the key: a typo never silently changes what
  runs or what is cached.
- A task with `command` runs `sh -c <command>` in the package directory
  (on Windows this would need a shell choice; not supported yet). Without
  `command`, a JS package falls back to its package manager script, as in v1.
- A repo without any packages runs top-level tasks in the repo root.
- `[packages."name"]` or `[packages."@scope/name"]` selects a discovered
  package by name; `[packages."./dir"]` selects it by directory.
  `dir` (alias `path`) creates a package for a non-JS repo. `deps` (alias
  `dependencies`) adds internal dependencies used by `^task`.

## Blood workspaces

With `workspace.blood` present, systo reads its `members` globs (`"apps/*"`,
`"pkg/**"`, plain directories) and parses each member's `package.blood`
(`name`, `entry`, and `deps` / `test_deps`). Workspace and `.Path` deps between
members become internal edges for `^build` and `^test`; `.Blood`/`.Git` deps are
external.

Default tasks (when the config or a `[packages."name".tasks.*]` override does
not define a command for that package):

- `build`: only for native `main()` entries:
  `blood build <entry> -o out/<name> --slot systo-<name>-build`, outputs
  `["out/<name>"]`. Non-native entries (wasm/cdylib `.root`) are omitted with a
  clear stderr note; add a `systo.toml` build task with their `--emit`/`--target` flags.
- `test`: per member, only that member's test files (`*_tests.blood`,
  `*_spec.blood`, `tests.blood`, inline `test` files), with a `--slot`; members
  without tests are a no-op.
- `check` / `lint`: one workspace-root task each (`//#check` = `blood check`,
  `//#lint` = `blood lint`) with a `--slot`. Blood has no `verify` command, so
  there is no default `verify`.

All default Blood tasks pass and hash `BLOOD_*` environment variables. Before a
missed Blood task runs inside a workspace with a root `package.lock`, systo runs
`blood pkg fetch` once (cached runs skip both). See [blood.md](blood.md) for
details and measurements.

Blood and JS/npm packages can live in one repo: package names must be unique;
JS packages keep their `package.json` scripts, Blood packages get the default
tasks above, and both share hashing, the local cache and the executor.

## Hashing and caching

Command tasks use the same hash as v1: task definition, input files, declared
env values, dependency hashes, `global_dependencies` files, global env values
and (for JS repos) the lockfile. `systo.toml`, `package.blood`, member
`package.lock`, `.blood-version`, `blood-lint.json` and `workspace.blood` are
always included in their package's inputs; root-level `workspace.blood`,
`package.blood`, `package.lock`, `.blood-version` and `blood-lint.json` are
hashed globally for every task in a Blood workspace. Declared outputs are left
out of default inputs even when `inputs` is unset, so a build does not change
its own or other tasks' hashes. Persistent tasks are not cached; nothing may
depend on one.

# systo.toml (v2 config) and Blood workspaces

`systo.toml` is the plain, language-agnostic config for any repo (Python, Go,
Rust, JS/TS, Blood, mixed). It is TOML and maps onto the same internal task
model as `turbo.json`: same graph, hashing, cache and executor.

## Which config is used

- Only `turbo.json` at the repo root: the v1 Turborepo-compatible loader,
  unchanged (including package `turbo.json` files).
- Only `systo.toml` at the repo root: the v2 loader. It may be combined with
  `workspace.blood` / `package.blood` and JS workspace packages (`package.json`
  workspaces or `pnpm-workspace.yaml`).
- No `systo.toml` and no `turbo.json`, but `workspace.blood`: the v2 loader with
  Blood workspace defaults (see below).
- Both `turbo.json` and `systo.toml` in the same directory: **error**. systo
  refuses to guess; keep one (remove `systo.toml` to use v1, remove `turbo.json`
  to use v2).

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
(`name`, and `entry` when present).

Default tasks (when the config or a `[packages."name".tasks.*]` override does
not define a command for that package):

- `build`: only for packages with an `entry`:
  `blood build <entry> -o out/<name>`, outputs `["out/<name>"]`
- `test`: `blood test`, for every Blood package

Blood and JS/npm packages can live in one repo: package names must be unique;
JS packages keep their `package.json` scripts, Blood packages get the default
tasks above, and both share hashing, the local cache and the executor.

## Hashing and caching

Command tasks use the same hash as v1: task definition, input files, declared
env values, dependency hashes, `global_dependencies` files, global env values
and (for JS repos) the lockfile. `systo.toml`, `package.blood` and
`workspace.blood` are always included in their package's inputs. Persistent
tasks are not cached; nothing may depend on one.

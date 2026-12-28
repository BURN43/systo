# clot (Blood package)

`blood build clot.main -o out/clot` builds the binary. One namespace per
folder; each has its tests next to it in `*_tests.blood`.

| Namespace | Folder | What it does |
|---|---|---|
| `clot` | `main.blood`, `error.blood`, `version.blood` | entry point, `clot.Error` (user-facing message), version |
| `clot.cli` | `cli/` | argument parsing: `run`, the `clot <task>` shorthand, flags (`--filter`/`-F` collected in order, `--dry[=text|json]`); refuses unsupported Turborepo flags by name |
| `clot.run` | `run/` | one run end to end: find the root, load workspace, root and package turbo.json files, build the graph, hash, then execute or print `--dry=json`/`--dry=text`, write the summary; one cache plan per task (`cache`, `--force`, `--cache`, `outputLogs`/`--output-logs`), `--dry` predicts HIT/MISS from the cache |
| `clot.workspace` | `workspace/` | root discovery, package manager, workspace globs (`pnpm-workspace.yaml`, `workspaces`), manifests, internal dependencies (Turborepo's rules, npm ranges) |
| `clot.jsonc` | `jsonc/` | JSONC to strict JSON with byte offsets kept, `line:column` for errors |
| `clot.config` | `config/` | `turbo.json` types and parsing (rejects the 1.x `pipeline` key); key policy (harmless keys ignored with a `-v` note, unimplemented ones are errors naming the key); package `turbo.json` `extends` merged like Turborepo 2.11 (`extends.blood`); the cache directory (`cache_dir`); the root `concurrency` (`concurrency`: whole numbers; `--concurrency` overrides it) |
| `clot.graph` | `graph/` | task graph from `dependsOn` (`^task`, `task`, `pkg#task`), cycle detection, topological order; `build_scoped` starts unqualified tasks only in a filter's packages; `check_persistent`: Turborepo's rules for `persistent` tasks (nothing depends on one; fewer of them than `--concurrency`, checked in real runs only) |
| `clot.filter` | `filter/` | `--filter` as in Turborepo 2.11: names and `*` globs, `pkg...`, `...pkg`, `^`, `!`, directories (`./apps/*`, `{dir}`), several filters; `select` gives the run's package scope. Git ranges and `tag:` are refused as not supported yet |
| `clot.exec` | `exec/` | the executor seam `exec.run(graph, options) -> Report`: bounded parallel scheduler (`--concurrency`, fail-fast, `--continue`, Ctrl-C/SIGTERM), process runner (own process group, stdin null, separate prefixed stdout/stderr, SIGTERM then SIGKILL, also for what is left of a stopped task's group after its process exited); per task a cache plan: a hit restores and replays instead of running, a success is stored; `stop-check.sh` checks real signals with `pgrep`, `dev-check.sh` checks `clot dev` with two persistent dev servers and their grandchildren |
| `clot.cache` | `cache/` | local cache (`docs/adr/local-cache-format.md`): one directory per task hash (outputs, log, manifest), stored through a temp dir and one rename, restored byte-identical with symlinks and empty dirs; `LogMode` (`outputLogs`) |
| `clot.summary` | `summary/` | run summary / dry-run JSON (`.clot/runs/<id>.json`), `with_facts` (hash, inputs, cache status per task), `--dry=text` |
| `clot.inputs` | `inputs/` | a package's default input files: git-ignore-aware walk (hidden files on, `.ignore` off, global excludes on) ∪ index-tracked files on disk (force-added) ∪ files below symlinked directories; never `git status`; nothing unreadable is skipped. `select` applies a task's `inputs` like Turborepo 2.11 (`globs.blood`: `$TURBO_DEFAULT$`, `!` negations, `$TURBO_ROOT$`, `../`, absolute globs refused); `outputs` selects output files for the cache (T5) |
| `clot.env` | `env/` | environment as Turborepo 2.11: `env`/`globalEnv` patterns (`*`, `!`) hashed with their values, `passThroughEnv`/`globalPassThroughEnv` passed but not hashed, strict mode (built-in pass-through list) or loose (`envMode`, `--env-mode`), framework inference (`frameworks.blood`, `--framework-inference`); per task: hash part and process environment (+ `TURBO_HASH`) |
| `clot.hash` | `hash/` | file hashes (Blake3; symlinks by target text) and task hashes (definition + inputs + dependency hashes); `global_part` (`globalDependencies` files, root `engines`, root dependencies, lockfile state; see `docs/adr/lockfile-and-global-hash.md`), `external_deps_part` (the package's lockfile closure); the environment part comes from `clot.env` |
| `clot.lockfile` | `lockfile/` | lockfile per package manager: pnpm v9 (last YAML document) and npm v2/v3 parsed into per-package external dependency closures (`Lockfile.closure`, `closure_hash`: format-independent, resolution included); yarn, bun and old formats hashed whole; unparseable pnpm/npm lockfiles are errors |

Later work plugs in as new folders called from `clot.run`; the executor keeps the contract documented on
`clot.exec.run_watched`; per-task environments go in `Options.env`.

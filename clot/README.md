# clot (Blood package)

`blood build clot.main -o out/clot` builds the binary. One namespace per
folder; each has its tests next to it in `*_tests.blood`.

| Namespace | Folder | What it does |
|---|---|---|
| `clot` | `main.blood`, `error.blood`, `version.blood` | entry point, `clot.Error` (user-facing message), version |
| `clot.cli` | `cli/` | argument parsing: `run`, the `clot <task>` shorthand, flags (`--filter`/`-F` collected in order, `--dry[=text|json]`); refuses unsupported Turborepo flags by name |
| `clot.run` | `run/` | one run end to end: find the root, load workspace and turbo.json, build the graph, hash, then execute or print `--dry=json`/`--dry=text`, write the summary; `cache_status` is where the cache lookup plugs in (T5) |
| `clot.workspace` | `workspace/` | root discovery, package manager, workspace globs (`pnpm-workspace.yaml`, `workspaces`), manifests, internal dependencies (Turborepo's rules, npm ranges) |
| `clot.jsonc` | `jsonc/` | JSONC to strict JSON with byte offsets kept, `line:column` for errors |
| `clot.config` | `config/` | `turbo.json` types and parsing (rejects the 1.x `pipeline` key) |
| `clot.graph` | `graph/` | task graph from `dependsOn` (`^task`, `task`, `pkg#task`), cycle detection, topological order; `build_scoped` starts unqualified tasks only in a filter's packages |
| `clot.filter` | `filter/` | `--filter` as in Turborepo 2.11: names and `*` globs, `pkg...`, `...pkg`, `^`, `!`, directories (`./apps/*`, `{dir}`), several filters; `select` gives the run's package scope. Git ranges and `tag:` are refused as not supported yet |
| `clot.exec` | `exec/` | the executor seam `exec.run(graph, options)` (sequential today) and the process runner with prefixed output |
| `clot.summary` | `summary/` | run summary / dry-run JSON (`.clot/runs/<id>.json`), `with_facts` (hash, inputs, cache status per task), `--dry=text` |
| `clot.inputs` | `inputs/` | a package's default input files: git-ignore-aware walk (hidden files on, `.ignore` off, global excludes on) ∪ index-tracked files on disk (force-added); never `git status`; nothing unreadable is skipped |
| `clot.hash` | `hash/` | file hashes (Blake3; symlinks by target text) and task hashes (definition + inputs + dependency hashes); extension points `global_part` / `external_deps_part` (T7) and `env_part` (T8) |

Later work plugs in as new folders (cache, lockfile, env)
called from `clot.run`; a parallel executor replaces the body of
`clot.exec.run` and keeps its documented contract.

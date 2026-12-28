# Compatibility with Turborepo 2.11.17

systo targets Turborepo 2.11.17, the newest 2.x release at the time of writing.
This matrix lists each key, flag and feature with its status. It is derived
from the source, the CLI help (`systo --help`, `systo/cli/cli.blood`) and the
parity scenarios (`parity/scenarios/`), not from assumptions. The parity suite
compares task sets, cache hits/misses, inputs, dependencies, scripts executed
and artifacts against the pinned `turbo` binary, and all its scenarios pass.

Status legend:

- **Supported** — behaves as in Turborepo 2.11.17.
- **Supported with difference** — works, with the noted deviation.
- **Not supported** — refused with an error ("refused") or accepted without
  effect ("ignored"), as noted.

## `turbo.json` keys

The root config may be `turbo.json` or `turbo.jsonc` (comments and trailing
commas); having both is an error, as in Turborepo 2.11.17. `init` refuses either
as "already configured". Scenario `jsonc-config`.

| Key | Status | Note |
|---|---|---|
| `tasks` | Supported | Turborepo 2.x format. The 1.x `pipeline` key is refused with a rename hint (`systo/config/turbo.blood`). |
| `tasks.*.dependsOn` (`task`, `^task`, `pkg#task`) | Supported | Graph, cycle detection and topological order in `systo/graph/graph.blood`. |
| `tasks.*.inputs` (globs, `$TURBO_DEFAULT$`, `$TURBO_ROOT$`, `!` negations) | Supported | `systo/inputs/globs.blood`; parity scenarios `inputs-options`, `inputs-excluded`. |
| `tasks.*.outputs` (globs, `!` negations, `$TURBO_ROOT$`) | Supported | Restored byte-identical; `outputs-restored`, `outputs-env-options`. |
| `tasks.*.cache` | Supported | `false` neither reads nor writes the cache. |
| `tasks.*.persistent` | Supported | Same rules as Turborepo: nothing may depend on a persistent task and fewer persistent tasks than concurrency. They are cached like Turborepo caches them (stored when they exit 0). |
| `tasks.*.env` (patterns `*`, `!`) | Supported | Hashed with values; `env-declared`. |
| `tasks.*.passThroughEnv` (patterns `*`, `!`) | Supported | Passed to tasks, not hashed. |
| `tasks.*.outputLogs` | Supported | `full`, `hash-only`, `new-only`, `errors-only`, `none`. |
| `tasks.*.interactive` | Not supported (ignored) | Parsed and merged, but the executor gives tasks no TTY/stdin; there is no interactive task handling. |
| `tasks.*.description`, `interruptible`, `tags` | Not supported (ignored) | Harmless keys; noted with `-v`. |
| `extends` in a package `turbo.json` | Supported | Must list `"//"` first; only `extends` and `tasks` (plus harmless keys) allowed; task names may not contain `#`. `package-extends` scenario. |
| `$TURBO_EXTENDS$` | Supported | Appends to the inherited array; `"extends": false` resets or excludes a task. |
| `globalEnv` | Supported | Hashed; patterns and exclusions. |
| `globalPassThroughEnv` | Supported | Passed, not hashed. |
| `globalDependencies` | Supported | Glob patterns, negations, directories; `global-deps`, `global-deps-normalized`. |
| `envMode` (`strict` / `loose`) | Supported | `env-mode-loose`; default `strict` with Turborepo's built-in pass-through list. |
| Framework inference | Supported | Inferred from package dependencies like Turborepo (`nextjs`, `vite`, `nuxtjs`, ...; `systo/env/frameworks.blood`); on by default, `--framework-inference=false` disables. `framework-inference` scenario. |
| `cacheDir` | Supported | Default `.systo/cache`; `--cache-dir` wins. |
| `cacheMaxSize` | Supported | B/KB/MB/GB/TB, 1024-based, or raw bytes; `"0"` or absent means no limit. LRU pruning after storing (`systo/config/turbo.blood`, `docs/adr/local-cache-format.md`). |
| `concurrency` | Supported with difference | Whole numbers only; percentage values are refused ("percentages are not supported yet"). |
| `futureFlags`, `ui`, `daemon`, `telemetry`, `remoteCache`, `tags`, `boundaries`, `noUpdateNotifier`, `cacheMaxAge`, `agentGuidance`, `experimentalObservability`, `dangerouslyDisablePackageManagerCheck`, `$schema`, `//` | Not supported (ignored) | Accepted without effect; noted with `-v`. They change neither the graph, hashing nor outputs. |
| Any other root or task key | Not supported (refused) | Error naming the key, never silently ignored (`systo/config/turbo.blood`). |
| Root `extends` | Not supported (refused) | `extends` belongs in a package `turbo.json`. |

## CLI flags

| Flag | Status | Note |
|---|---|---|
| `systo run <task>...`, `systo <task>...` | Supported | Shorthand for `run`; `pkg#task` selects one package's task. |
| Single-package repositories | Supported | A root `package.json` with no workspace config is a single-package workspace, as in Turborepo 2.11.17: task ids are bare names (`build`), `^task` dependencies are accepted and ignored, `--filter=./` and `--filter=//` select the root, and `--single-package` forces the root package of a monorepo into this mode. |
| `systo dev` / persistent tasks | Supported | Runs persistent tasks uncached, in parallel, until Ctrl-C; process groups get SIGTERM then SIGKILL. |
| `--filter`/`-F` names, `*` globs, `pkg...`, `...pkg`, `^`, `!`, directories, `{dir}` | Supported | `filter` scenario; `systo/filter/filter.blood`. |
| `--filter` git ranges `[base...head]`, `[base..head]`, `[base]` | Supported | Includes uncommitted changes where Turborepo does (`[HEAD^1]`). |
| `--filter` `tag:` | Not supported (refused) | "tag filters are not supported yet". |
| `--dry`, `--dry=text`, `--dry=json`, `--dry-run` | Supported with difference | Prints tasks, hashes, inputs and predicted HIT/MISS. JSON is systo's own documented format, not Turborepo's undocumented one. |
| `--summarize` | Supported with difference | Writes `.systo/runs/<id>.json` in systo's own format (no `--summarize-format`). |
| `--continue`, `--continue=always\|never` | Supported | Also accepts `true`/`false`. |
| `--force` | Supported | Skips reads, still stores results. |
| `--concurrency=<n>` | Supported with difference | Whole numbers ≥ 1; percentages refused. |
| `--cache=<spec>` | Supported with difference | `local:rw`, `local:r`, `local:w`, `local:` honored. `remote:` parts are validated but do nothing (no remote cache). |
| `--cache-dir=<dir>` | Supported | |
| `--cache-compression=none\|zstd` | Supported | `zstd` stores output files compressed in the local cache; restored transparently (`docs/adr/local-cache-format.md`). |
| `--env-mode[=strict\|loose]` | Supported | Bare `--env-mode` is `strict`. |
| `--framework-inference[=true\|false]` | Supported | On by default. |
| `--output-logs=<mode>` | Supported | `full`, `hash-only`, `new-only`, `errors-only`, `none`; overrides task `outputLogs`. |
| `--watch` (and `systo watch`) | Supported with difference | Reruns affected tasks on input changes, v1 (`turbo.json`) repos only. Refused for `systo.toml`/Blood workspaces. |
| `--config=<file>` (and `SYSTO_CONFIG`) | systo extension | Reads the root config from `<file>` instead of `<root>/turbo.json`; repo root unchanged; `--config` wins over `SYSTO_CONFIG`; file hashed like `turbo.json`. |
| `--color`, `--no-color` | Supported | Auto honors `NO_COLOR`, `FORCE_COLOR` and non-TTY stdout. |
| `-v`, `-vv`, `--verbosity` | Supported | systo-specific: `-v` notes, `-vv` trace to stderr. |
| `-h`/`--help`, `--version`/`-V` | Supported | |
| `--no-cache` | Not supported (refused) | Unknown option. Use `--cache=local:` or `cache: false`. |
| `--parallel` | Not supported (refused) | Named as not supported yet. |
| `--only` | Not supported (refused) | Named as not supported yet. |
| `--affected` | Not supported (refused) | Named as not supported yet; use `--filter=[base...head]`. |
| `--graph` | Not supported (refused) | Named as not supported yet. |
| `--profile`, `--anon-profile` | Not supported (refused) | Named as not supported yet. |
| `--log-order`, `--log-prefix` | Not supported (refused) | Named as not supported yet. |
| `--ui=<mode>` | Not supported (refused) | No TUI/stream selector. |
| `--daemon`, `--no-daemon` | Not supported (refused) | There is no daemon. |
| `--remote-only` | Not supported (refused) | No remote cache. |
| `--token`, `--team`, `--api` | Not supported (refused) | No remote cache / API login. |
| `--single-package` | Not supported (refused) | Named as not supported yet. |
| `--cwd`, `--root-turbo-json`, `--pkg-inference-root` | Not supported (refused) | Named as not supported yet. |
| `--summarize-format` | Not supported (refused) | Named as not supported yet. |
| Arguments after `--` passed to scripts | Not supported (refused) | Explicit error. |
| Other unknown flags | Not supported (refused) | `unknown option` error. |
| Environment variables `TURBO_FORCE`, `TURBO_CACHE` | Not supported (ignored) | Not read; use `--force` / `--cache` (`docs/adr/local-cache-format.md`). |
| Environment variable `TURBO_HASH` | Supported | Set in each task's environment to its task hash. |

## Features

| Feature | Status | Note |
|---|---|---|
| Local cache | Supported with difference | Content-addressed directory per hash, restored byte-identical; on a hit, output files whose size, mode and BLAKE3 content match the entry are left untouched and only missing or different ones are written. Format and hashes differ from Turborepo, so a `.turbo` cache directory cannot be shared. `--cache-compression=zstd` and `cacheMaxSize` LRU are supported. |
| Remote cache | Not supported by design | Blood's TLS is unaudited, so v1 ships local-only. The Turborepo `/v8/artifacts` API is a later candidate; `remote:` in `--cache` does nothing. |
| Daemon | Not supported | No background daemon; runs are self-contained. |
| Watch mode | Supported with difference | v1 (`turbo.json`) only; v2 configs are refused. |
| TUI / native UI (`--ui`) | Not supported | Line-based prefixed output only. The `ui/` folder is a contributor check TUI, not part of the CLI. |
| Browser UI | Not supported | Not planned. |
| Generators (`gen`), `prune`, `login`, `link`, other `turbo` subcommands | Not supported | Not implemented; such words are treated as task names. |
| Run summaries (`--summarize`) | Supported with difference | Own JSON format under `.systo/runs/`. |
| `--dry=json` | Supported with difference | Own documented format. |
| Package manager scripts | Supported | npm, pnpm, yarn, bun detected (`systo/workspace/discover.blood`); scripts run through the package manager. |
| Workspace discovery | Supported | `pnpm-workspace.yaml`, `package.json` `workspaces`; `npm-workspace`, `workspace-protocol` scenarios. pnpm `workspace:` specifiers follow Turborepo 2.11.17: `workspace:*`/`^`/`~` and `workspace:<alias>@*`/`^`/`~` are internal; a scoped exact version like `workspace:@scope/x@1.0.0` is parsed as a path and adds no edge (prisma's `workspace:@repo/prisma-bin@8.0.1`); an unscoped `workspace:x@1.0.0` falls back to the dependency key name; `npm:` aliases stay external. |
| pnpm and npm lockfile hashing | Supported with difference | Per-package dependency closures (pnpm v9, npm v2/v3). Unparseable lockfiles are errors instead of a whole-file fallback. Resolution (integrity) is hashed too, which is stricter than Turborepo. |
| yarn and bun lockfile hashing | Supported with difference | Hashed whole; more misses possible, never a wrong hit (`docs/adr/lockfile-and-global-hash.md`). |
| Sparse checkouts and submodules | Supported with difference | Sparse index entries are hashed (Turborepo drops them); unreadable index formats are refused; non-git dirs warn on stderr (`docs/adr/sparse-checkouts-and-non-git-repos.md`). |
| Platforms | Supported with difference | Prebuilt binaries: macOS arm64 (macOS 14.4+), Linux x86-64 and arm64 (static). No Intel Mac. Windows: use WSL 2 with the Linux binary; native Windows is experimental, not covered by CI parity runs, and has no prebuilt binary (Blood's Windows support is experimental). The systo Compare app is macOS-only in this beta. |
| Blood workspaces (`workspace.blood`, `package.blood`) | Supported | systo extension (v2), no Turborepo equivalent. See `docs/configuration.md`. |
| `systo.toml` (v2 config) | Supported | systo extension for any language. Same graph, hashing, cache and executor; no watch mode. See `docs/configuration.md`. |
| `systo init` | systo extension | No Turborepo equivalent here: suggests a Turborepo-compatible `turbo.json` for plain JS workspaces, and can learn `build` outputs from a baseline build via `--snapshot` / `--observe`. Refuses repos already configured. See `docs/configuration.md`. |

## Intended differences: where systo is stricter than Turborepo

1. **Root internal dependency files keep their package prefix in the global
   hash.** Turborepo 2.11.17 merges the files of the root package's transitive
   workspace dependencies into one map keyed only by package-relative path;
   when two packages share a relative path, the later package shadows the
   earlier one, so edits to the shadowed file are invisible and every task can
   get a wrong cache hit (nuxt: editing `packages/nitro-compat/src/diagnostics.ts`
   changes 1 task in turbo, 76 in systo). systo prefixes paths with the package
   name and includes all dependency kinds, including `peerDependencies`, so
   no internal package is hidden. Repro: two root dependencies each with
   `src/same.ts`, edit the first one; turbo's global hash is unchanged, systo's
   changes. Parity scenario `root-shadow` (expected DIFF). No matching
   `vercel/turborepo` issue was found in a read-only `gh search` on 2026-12-28
   (related: #13384, #11908).
2. **`workspace:@scope/name@1.2.3` is a graph edge.** pnpm links the workspace
   package for an aliased exact `workspace:` specifier, so the dependency is
   real; Turborepo 2.11.17 drops the edge, allowing the dependent task to run
   before its dependency and missing invalidation when it changes. systo
   resolves every `workspace:` specifier that names a workspace package (the
   same alias/path rules as pnpm), while `npm:` aliases stay external. Repro:
   `app` has `"prisma": "workspace:@repo/prisma-bin@8.0.1"`; turbo's
   `app#build` has no dependency, systo's depends on `@repo/prisma-bin#build`
   (prisma has 3 such edges). Parity scenario `workspace-protocol` (expected
   DIFF). Checked `vercel/turborepo` issues on 2026-12-28: no existing report
   found.
3. **Literal paths with glob characters are selected literally** (e.g.
   `inputs: ["src/[id]/page.js"]`); turbo 2.11.17 reads `[id]` as a character
   class and misses edits (`#14843`). systo first checks whether the pattern
   names an existing path.
4. **Local `file:`/`link:` dependencies outside the workspace are hashed**
   (`#14844`), with a 128 MB cap that errors clearly rather than skipping.
5. **Inputs edited while a task runs are re-hashed after it finishes**; if they
   changed, the cache entry is not stored (`#14835`, `#10111`).
6. **Restore writes through a temp file and atomic rename**, so a killed
   restore never leaves a partial output (`#14837`).
7. **A task with non-empty declared `outputs` that produces no matching files
   is not cached.** systo prints `systo: <task> declared outputs but produced
   none; not caching` and stores no entry. Turborepo 2.11.17 stores an empty
   entry with a warning, so later cache hits restore nothing.

## Known differences from Turborepo

- **No remote cache.** v1 is local-only because Blood's TLS is unaudited.
- **No watch mode for v2 configs** (`systo.toml`, Blood workspaces); refused
  with a message. v1 `turbo.json` repos have watch mode.
- **No TUI, daemon, generators, `prune`, `--affected`, or `tag:` filters.**
  Unsupported Turborepo flags are refused by name, never ignored.
- **yarn and bun lockfiles are hashed whole.** This can cause more cache
  misses than Turborepo; it never causes a wrong cache hit.
- **Stricter lockfile handling.** Per-package closures include each package's
  resolution (integrity/tarball), not just key and version. An unparseable
  pnpm or npm lockfile is an error naming file and position.
- **Stricter inputs.** Sparse-checkout entries are hashed from the git index
  instead of dropped; symlinked directories are walked; unreadable index
  formats are refused with the workaround. Outside a git repository, inputs
  are the files on disk not matched by `.gitignore`, with a stderr warning.
- **Config is never silently ignored.** Keys that would change the graph,
  hashing or outputs are errors naming the key. Harmless keys (`$schema`,
  `ui`, `daemon`, `tags`, `boundaries`, `telemetry`, `futureFlags`,
  `remoteCache`, ...) are accepted and noted only with `-v`.
- **Persistent tasks are cached** when they exit 0, matching Turborepo 2.11
  (verified with probes). Nothing may depend on a persistent task.
- **Cache format and hashes differ** from Turborepo; a Turborepo cache
  directory cannot be shared. `.turbo/turbo-<task>.log` files are not
  written, and `TURBO_FORCE`/`TURBO_CACHE` are not read.
- **Run summaries and `--dry=json` use systo's own format**, not Turborepo's
  undocumented format; the package scripts' arguments after `--` are refused.
- **The npm `systo` wrapper adds about 25 ms per invocation**; install the
  binary directly or set `SYSTO_BINARY` to skip it. The CLI itself is not Node
  and needs no Blood toolchain.

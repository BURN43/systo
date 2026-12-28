# systo for coding agents

systo is a monorepo task runner: it reads `turbo.json` or `systo.toml`, builds a
task graph, runs the tasks in dependency order and caches results locally in
`.systo/cache`. It has no daemon and no remote cache.

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh
```

Installs `systo` to `~/.local/bin/systo`. Homebrew: `brew install BURN43/tap/systo`.
npm: `npm install --save-dev systo@beta` (the beta is on the `beta` dist-tag;
`npx systo` works once installed). See [installing.md](installing.md).

## Commands

```sh
systo run build test lint       # run tasks and their dependencies
systo build test                # same as above (shorthand)
systo run build --dry=json      # plan only: print the task graph as JSON, run nothing
systo run build --filter=web... # limit to a package and its dependencies
systo run build --continue      # keep going after a task fails
systo run build --force         # ignore cache hits and run every task
systo init --print              # suggest a turbo.json for a repo without one (stdout, no writes)
systo --help                    # all flags
```

`--dry=json` prints `tasks` in dependency order. Each task has:

- `taskId`: `package#task` (for example `@acme/core#build`)
- `cache.status`: `HIT` or `MISS`
- `dependencies`: taskIds that must finish first
- `command`: the command that will run
- `hash`, `inputs`, `directory`, `package`, `task`

Check `cache.status` and `hash` to see what will be skipped and what changed.
Use `--dry=json` before running to plan, without side effects.

## Exit codes

- `0`: all tasks succeeded (including cache hits).
- Task failure: the largest exit code of the failed tasks (for example `7`).
- `1`: systo refused the input; the reason is on stderr as `systo: ...`
  (bad config, unknown task, missing binary).
- `130` / `143`: interrupted (SIGINT / SIGTERM).

## Cache hits

A cache hit (`cache hit, replaying logs ...`) means the task inputs and
environment match a stored entry: systo does not run the command. It replays
the saved log and restores the declared `outputs` files. Outputs on disk are
kept only if their content matches the cached manifest; otherwise they are
rewritten. A miss runs the task and stores the result. A hit is not a test
result from this moment — the inputs are unchanged, so the previous result is
still valid.

## Rules

- Never edit `.systo/` (cache, runs, config). Never hand-edit cache entries.
- Use `systo run` instead of running package scripts directly, so the cache
  and graph stay consistent.
- Prefer `--dry=json` to inspect the plan and `--filter` to limit work.
- Change inputs (source, config, declared env) to force a fresh result, not
  the cache.
- After a failure, fix the code and run the same command again.
- For a repo without a task runner, `systo init --print` shows the suggested
  `turbo.json`; write it only when intended (`systo init`).
- Config formats and schema: [configuration.md](configuration.md).

## Reading a failure

A failed task prints its log prefixed with `package:task:`. The last lines
show the exit code, for example:

```text
systo: @acme/core#build: `npm run build` exited with 7
```

Tasks that depend on the failed task are skipped. Fix the cause, then rerun
the same command; completed independent tasks come from the cache. Use
`--continue` to see all failures in one run.

# Python + Go monorepo example

## What it shows

Three packages configured purely in `systo.toml` (v2), with no `turbo.json`
and no JavaScript:

- `shared` — Python library package (`packages/shared`)
- `pyapp` — Python app that imports `shared` and reads its built output
- `goapp` — Go app that depends on `shared` via `deps` and packages the shared
  greeting into its build output

`systo` runs the `build` task dependencies first (`depends_on = ["^build"]`),
caches `dist/**` and `bin/**`, and reuses those results on the next run.
`test` depends on `build`.

Each package's task uses an explicit shell `command` under
`[packages."<name>".tasks.<task>]`. The Go package has a real `go.mod` and
`main.go` with a unit test; if Go is installed the scripts run `go build` and
`go test` (verified with Go 1.27.5), and a failing build fails the task.
Only without Go do they print a `NOTE:` and write a shell stand-in with the
same output, so the example still runs anywhere.

## Files

- `systo.toml` — task graph, inputs, outputs and per-package commands
- `packages/shared` — Python library, build script, unittest
- `packages/pyapp` — Python app depending on `shared`
- `packages/goapp` — Go module depending on `shared`
- `.gitignore` — ignores `dist/`, `bin/`, `.systo/`, Python caches

## Commands

Run from `examples/python-go/` (use `../../out/systo` instead of `systo` if the
binary is not on `PATH`):

```sh
# 1. Build in dependency order (cache misses)
systo run build

# 2. Build again (all tasks hit the cache)
systo run build

# 3. Run tests (depends on build; second run hits the cache)
systo run test
systo run test

# 4. Change one input and rebuild: shared, pyapp and goapp miss
sed -i '' 's/hello from shared/hello from shared!/' packages/shared/src/greeting.py
systo run build
```

(On Linux use `sed -i` without the `''`.)

Inspect the produced files: `packages/shared/dist/greeting.txt`,
`packages/pyapp/dist/app.txt`, `packages/goapp/bin/greeting.txt`.

## Delete the cache

```sh
rm -rf .systo
```

Outputs can be removed with `rm -rf packages/*/dist packages/*/bin`.

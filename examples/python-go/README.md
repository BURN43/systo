# Python + Go monorepo example

## What it shows

Three packages configured purely in `clot.toml` (v2), with no `turbo.json`
and no JavaScript:

- `shared` — Python library package (`packages/shared`)
- `pyapp` — Python app that imports `shared` and reads its built output
- `goapp` — Go app that depends on `shared` via `deps` and packages the shared
  greeting into its build output

`clot` runs the `build` task dependencies first (`depends_on = ["^build"]`),
caches `dist/**` and `bin/**`, and reuses those results on the next run.
`test` depends on `build`.

Each package's task uses an explicit shell `command` under
`[packages."<name>".tasks.<task>]`. The Go package has a real `go.mod` and
`main.go`; if `go` is on `PATH` the scripts run `go build` and `go test`,
otherwise they write a shell stand-in with the same output. (This example
was verified on a machine without Go, using that fallback.)

## Files

- `clot.toml` — task graph, inputs, outputs and per-package commands
- `packages/shared` — Python library, build script, unittest
- `packages/pyapp` — Python app depending on `shared`
- `packages/goapp` — Go module depending on `shared`
- `.gitignore` — ignores `dist/`, `bin/`, `.clot/`, Python caches

## Commands

Run from `examples/python-go/` (use `../../out/clot` instead of `clot` if the
binary is not on `PATH`):

```sh
# 1. Build in dependency order (cache misses)
clot run build

# 2. Build again (all tasks hit the cache)
clot run build

# 3. Run tests (depends on build; second run hits the cache)
clot run test
clot run test

# 4. Change one input and rebuild: shared, pyapp and goapp miss
sed -i '' 's/hello from shared/hello from shared!/' packages/shared/src/greeting.py
clot run build
```

(On Linux use `sed -i` without the `''`.)

Inspect the produced files: `packages/shared/dist/greeting.txt`,
`packages/pyapp/dist/app.txt`, `packages/goapp/bin/greeting.txt`.

## Delete the cache

```sh
rm -rf .clot
```

Outputs can be removed with `rm -rf packages/*/dist packages/*/bin`.

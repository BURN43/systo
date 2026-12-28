# hemo examples

Small, self-contained repositories showing hemo on real workspace layouts.

1. [turborepo/](turborepo/) — an existing Turborepo workspace (`turbo.json`,
   pnpm/npm workspaces) run unchanged with `hemo run build`.
2. [python-go/](python-go/) — a Python + Go monorepo with `hemo.toml` (v2),
   explicit `[packages]`, `dir`, `deps` and shell `command` tasks.
3. [mixed-ts-rust/](mixed-ts-rust/) — a TypeScript package and a Rust crate in
   one `hemo.toml` task graph, sharing `depends_on = ["^build"]`.

Each example has zero external dependencies and its own README with the exact
commands. Build the binary from the repository root first:

```sh
blood build hemo.main -o out/hemo
```

Then, inside an example directory, use `hemo` (or `../../out/hemo` if you have
not installed it):

```sh
cd examples/turborepo
hemo run build
hemo run build   # cache hit
```

The cache for every example lives in its own `.hemo/` directory (ignored by
git). Delete it with:

```sh
rm -rf .hemo
```

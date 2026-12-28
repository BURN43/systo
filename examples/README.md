# systo examples

Small, self-contained repositories showing systo on real workspace layouts.

1. [turborepo/](turborepo/) — an existing Turborepo workspace (`turbo.json`,
   pnpm/npm workspaces) run unchanged with `systo run build`.
2. [python-go/](python-go/) — a Python + Go monorepo with `systo.toml` (v2),
   explicit `[packages]`, `dir`, `deps` and shell `command` tasks.
3. [mixed-ts-rust/](mixed-ts-rust/) — a TypeScript package and a Rust crate in
   one `systo.toml` task graph, sharing `depends_on = ["^build"]`.

Each example has zero external dependencies and its own README with the exact
commands. Build the binary from the repository root first:

```sh
blood build systo.main -o out/systo
```

Then, inside an example directory, use `systo` (or `../../out/systo` if you have
not installed it):

```sh
cd examples/turborepo
systo run build
systo run build   # cache hit
```

The cache for every example lives in its own `.systo/` directory (ignored by
git). Delete it with:

```sh
rm -rf .systo
```

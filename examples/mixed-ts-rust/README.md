# Mixed TypeScript + Rust example

## What it shows

A TypeScript package (`web`) and a Rust crate (`rust-core`) share one
`clot.toml` task graph. `web` declares `deps = ["rust-core"]`, so
`depends_on = ["^build"]` builds Rust first; the TypeScript build script then
runs the Rust binary and writes the result into `dist/bundle.txt`.

- JavaScript workspace discovery gives `web` its package.json scripts.
- `rust-core` is declared under `[packages."rust-core"]` with explicit shell
  `command` tasks.
- Outputs (`dist/**`, `target/**`) are cached and restored.

The Rust scripts use `cargo build --release` / `cargo test` when a working
Rust toolchain is present (verified with Rust 1.99.1); a failing build fails
the task. Only if no toolchain is usable do they print a `NOTE:` and write a
shell stand-in with the same output, so the example still runs anywhere. If
you select the toolchain with `RUSTUP_TOOLCHAIN`, pass it through
(`--env-mode=loose` or `passThroughEnv`), since clot filters the environment
in strict mode like Turborepo. TypeScript scripts run through Node's built-in type stripping,
so Node 22.18+ is required; no npm dependencies are installed.

## Files

- `clot.toml` — one graph for both packages, with per-package overrides
- `package.json` — root workspaces declaring `packages/web`
- `packages/web` — TypeScript app with `build.ts` and `test.ts` scripts
- `packages/rust-core` — Rust crate (`Cargo.toml`, `src/main.rs`) plus build
  and test shell scripts
- `.gitignore` — ignores `dist/`, `target/`, `.clot/`, `node_modules/`

## Commands

Run from `examples/mixed-ts-rust/` (use `../../out/clot` instead of `clot`
if the binary is not on `PATH`):

```sh
# 1. Build Rust, then TypeScript (cache misses)
clot run build

# 2. Build again (all tasks hit the cache)
clot run build

# 3. Run tests (depends on build; second run hits the cache)
clot run test
clot run test

# 4. Change the Rust source and rebuild: both packages miss
sed -i '' 's/hello from rust-core/hello from rust-core v2/' packages/rust-core/src/main.rs
clot run build
```

(On Linux use `sed -i` without the `''`.)

## Delete the cache

```sh
rm -rf .clot
```

Outputs can be removed with `rm -rf packages/web/dist packages/rust-core/target`.

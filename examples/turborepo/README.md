# Turborepo drop-in example

## What it shows

A small existing-style Turborepo workspace is not modified at all. `systo`
reads `turbo.json` and the root `package.json` workspaces, runs `@acme/core`
before its dependents `@acme/app` and `@acme/cli` (`dependsOn: ["^build"]`),
stores the declared `outputs` (`dist/**`), and reuses the cache when inputs
and the `BUILD_TAG` env value are unchanged.

Packages use shell scripts only, so no `npm install` / `node_modules` is
needed.

## Files

- `package.json` — root npm workspaces (`packages/*`)
- `turbo.json` — `build` task with `^build`, `inputs`, `outputs`, `env`;
  `test` task with `dependsOn: ["build"]`
- `packages/core` — shared package, no internal dependencies
- `packages/app`, `packages/cli` — depend on `@acme/core`
- `.gitignore` — ignores `node_modules/`, `dist/`, `.systo/`

## Commands

Run from `examples/turborepo/` (use `../../out/systo` instead of `systo` if the
binary is not on `PATH`):

```sh
# 1. Build in dependency order (cache misses)
systo run build
# or the shorthand: systo build

# 2. Build again (all tasks hit the cache)
systo run build

# 3. Run tests (cached too)
systo run test

# 4. Change one input and rebuild: core, app and cli miss
echo "// edited" >> packages/core/src/index.js
systo run build
```

Setting `BUILD_TAG` also changes the task hash because it is listed under
`env`:

```sh
BUILD_TAG=nightly systo run build
```

## Delete the cache

```sh
rm -rf .systo
```

Outputs can be removed with `rm -rf packages/*/dist`.

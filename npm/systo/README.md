# systo

[systo](https://github.com/BURN43/systo) is a Turborepo-compatible monorepo task
runner. This package installs the prebuilt `systo` binary for your platform and
puts `systo` on your `PATH`.

```sh
npm install --save-dev systo   # or pnpm add -D / yarn add -D / bun add -d
npx systo build
```

Prebuilt for macOS arm64 (14.4 or newer), Linux x86-64 and Linux arm64 (static
binaries, any distribution including Alpine). No Blood toolchain needed.

## How it picks the binary

Like esbuild and turbo, `systo` lists one package per platform as an
optional dependency: `systo-darwin-arm64`, `systo-linux-x64`,
`systo-linux-arm64`. Each declares its `os` and `cpu`, so your package
manager downloads only the one that fits. `systo` is a small Node script that
starts that binary and passes arguments, output and the exit code through.

Why not a postinstall script that downloads the binary from GitHub releases:

- **No network beyond the registry.** Installs work behind proxies and
  registry mirrors, from offline caches, and in sandboxes that block GitHub.
- **Works with `--ignore-scripts`** and with pnpm and bun, which don't run
  dependency install scripts unless you allow them.
- **Integrity comes from the lockfile.** The binary is part of an npm tarball,
  so its hash sits in your lockfile like any other package; there is no
  second download to verify.

The cost: the Node wrapper adds about 25 ms per `systo` invocation (median of
30 runs on an Apple M-series Mac with Node 26: 26.9 ms through the wrapper vs
1.3 ms for the binary alone). For zero overhead, install the binary directly
with [install.sh](https://github.com/BURN43/systo/blob/main/install.sh), or set
`SYSTO_BINARY` to a systo binary to make the wrapper use it.

If you install with `--omit=optional` / `--no-optional`, the platform package
is missing and `systo` tells you so.

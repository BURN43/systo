# Installing clot

> [!NOTE]
> No release exists yet. These are the ways clot will be installed once the
> first `v*` tag is published.

Prebuilt binaries:

| Platform | Binary | Runs on |
|---|---|---|
| macOS, Apple silicon | `clot-macos-arm64` | macOS 14.4 or newer; ad-hoc signed |
| Linux x86-64 | `clot-linux-x64` | any x86-64 CPU, any distribution (static, no glibc needed; Alpine works) |
| Linux arm64 | `clot-linux-arm64` | any armv8 CPU, any distribution (static) |

Intel Macs and Windows have no prebuilt binary.

Windows: experimental — not covered by CI parity runs; please report issues.

## clot Compare (macOS app, beta)

A native app that compares clot with Turborepo on a monorepo, for macOS arm64
(14.4 or newer) with `turbo` installed (`npm i -g turbo`).

1. Download `clot-compare-<version>-macos-arm64.dmg` and `SHA256SUMS` from the
   [release page](https://github.com/BURN43/clot/releases).
2. Verify the DMG in the folder holding both files:
   ```sh
   shasum -a 256 -c --ignore-missing SHA256SUMS
   ```
3. Open the DMG and drag **clot Compare** to Applications.
4. First open: right-click (Control-click) **clot Compare** → **Open**, because
   the app is ad-hoc signed, not notarized. You only need to do this once.

Windows and Linux app builds: later.

## npm (JavaScript projects)

```sh
npm install --save-dev clot-run
npx clot build
```

The package is `clot-run`; the command is `clot`. It needs no install
scripts and no network access beyond the registry. See
[npm/clot-run/README.md](../npm/clot-run/README.md).

## Homebrew (macOS and Linux)

```sh
brew tap BURN43/tap
brew install clot
```

The formula lives in the tag repository `BURN43/homebrew-tap` (not created
yet). It is generated from the release's `SHA256SUMS`; Homebrew accepts
`clot-macos-arm64`, `clot-linux-x64` and `clot-linux-arm64` and runs on
macOS arm64 and Linux. Intel Macs have no prebuilt binary.

## install.sh

```sh
curl -fsSL https://raw.githubusercontent.com/BURN43/clot/main/install.sh | sh
```

It picks the binary for your OS and CPU, downloads it and `SHA256SUMS` from
the GitHub release, refuses to install if the sha256 doesn't match, and
installs to `~/.local/bin/clot`. No sudo. Options:

```sh
curl -fsSL .../install.sh | sh -s -- --version v0.1.0     # a specific release
curl -fsSL .../install.sh | sh -s -- --prefix /opt/clot   # installs /opt/clot/bin/clot
```

## By hand

Download `clot-<platform>` and `SHA256SUMS` from the
[release page](https://github.com/BURN43/clot/releases), then:

```sh
sha256sum -c --ignore-missing SHA256SUMS   # macOS: shasum -a 256 -c --ignore-missing SHA256SUMS
chmod +x clot-linux-x64 && mv clot-linux-x64 ~/.local/bin/clot
```

On macOS, a binary downloaded with a browser gets a quarantine flag and
Gatekeeper refuses it (the binary is ad-hoc signed, not notarized). Remove the
flag with `xattr -d com.apple.quarantine clot-macos-arm64`. npm and
`install.sh` (curl) don't set the flag.

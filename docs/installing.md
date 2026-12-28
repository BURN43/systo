# Installing hemo

> [!NOTE]
> No release exists yet. These are the ways hemo will be installed once the
> first `v*` tag is published.

Prebuilt binaries:

| Platform | Binary | Runs on |
|---|---|---|
| macOS, Apple silicon | `hemo-macos-arm64` | macOS 14.4 or newer; ad-hoc signed |
| Linux x86-64 | `hemo-linux-x64` | any x86-64 CPU, any distribution (static, no glibc needed; Alpine works) |
| Linux arm64 | `hemo-linux-arm64` | any armv8 CPU, any distribution (static) |

Intel Macs and Windows have no prebuilt binary.

Windows: experimental — not covered by CI parity runs; please report issues.

## hemo Compare (macOS app, beta)

A native app that compares hemo with Turborepo on a monorepo, for macOS arm64
(14.4 or newer) with `turbo` installed (`npm i -g turbo`).

1. Download `hemo-compare-<version>-macos-arm64.dmg` and `SHA256SUMS` from the
   [release page](https://github.com/BURN43/hemo/releases).
2. Verify the DMG in the folder holding both files:
   ```sh
   shasum -a 256 -c --ignore-missing SHA256SUMS
   ```
3. Open the DMG and drag **hemo Compare** to Applications.
4. First open: right-click (Control-click) **hemo Compare** → **Open**, because
   the app is ad-hoc signed, not notarized. You only need to do this once.

Windows and Linux app builds: later.

## npm (JavaScript projects)

```sh
npm install --save-dev hemo
npx hemo build
```

The package is `hemo`; the command is `hemo`. It needs no install
scripts and no network access beyond the registry. See
[npm/hemo/README.md](../npm/hemo/README.md).

## Homebrew (macOS and Linux)

```sh
brew tap BURN43/tap
brew install hemo
```

The formula lives in the tag repository `BURN43/homebrew-tap` (not created
yet). It is generated from the release's `SHA256SUMS`; Homebrew accepts
`hemo-macos-arm64`, `hemo-linux-x64` and `hemo-linux-arm64` and runs on
macOS arm64 and Linux. Intel Macs have no prebuilt binary.

## install.sh

```sh
curl -fsSL https://raw.githubusercontent.com/BURN43/hemo/main/install.sh | sh
```

It picks the binary for your OS and CPU, downloads it and `SHA256SUMS` from
the GitHub release, refuses to install if the sha256 doesn't match, and
installs to `~/.local/bin/hemo`. No sudo. Options:

```sh
curl -fsSL .../install.sh | sh -s -- --version v0.1.0     # a specific release
curl -fsSL .../install.sh | sh -s -- --prefix /opt/hemo   # installs /opt/hemo/bin/hemo
```

## By hand

Download `hemo-<platform>` and `SHA256SUMS` from the
[release page](https://github.com/BURN43/hemo/releases), then:

```sh
sha256sum -c --ignore-missing SHA256SUMS   # macOS: shasum -a 256 -c --ignore-missing SHA256SUMS
chmod +x hemo-linux-x64 && mv hemo-linux-x64 ~/.local/bin/hemo
```

On macOS, a binary downloaded with a browser gets a quarantine flag and
Gatekeeper refuses it (the binary is ad-hoc signed, not notarized). Remove the
flag with `xattr -d com.apple.quarantine hemo-macos-arm64`. npm and
`install.sh` (curl) don't set the flag.

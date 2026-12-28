# Installing systo

> [!NOTE]
> No release exists yet. These are the ways systo will be installed once the
> first `v*` tag is published.

Prebuilt binaries:

| Platform | Binary | Runs on |
|---|---|---|
| macOS, Apple silicon | `systo-macos-arm64` | macOS 14.4 or newer; ad-hoc signed |
| Linux x86-64 | `systo-linux-x64` | any x86-64 CPU, any distribution (static, no glibc needed; Alpine works) |
| Linux arm64 | `systo-linux-arm64` | any armv8 CPU, any distribution (static) |

Intel Macs and Windows have no prebuilt binary.

Windows: use WSL (Windows Subsystem for Linux) and install the Linux binary there
with any method below. `npx systo` in native PowerShell or cmd does not work yet
(no Windows package). A native Windows build is experimental and planned.

## systo Compare (macOS app, beta)

A native app that compares systo with Turborepo on a monorepo, for macOS arm64
(14.4 or newer) with `turbo` installed (`npm i -g turbo`).

1. Download `systo-compare-<version>-macos-arm64.dmg` and `SHA256SUMS` from the
   [release page](https://github.com/BURN43/systo/releases).
2. Verify the DMG in the folder holding both files:
   ```sh
   shasum -a 256 -c --ignore-missing SHA256SUMS
   ```
3. Open the DMG and drag **systo Compare** to Applications.
4. First open: right-click (Control-click) **systo Compare** → **Open**, because
   the app is ad-hoc signed, not notarized. You only need to do this once.

The app is macOS-only in this beta. Linux and Windows builds are planned; on
those systems use the `systo` command line.

## npm (JavaScript projects)

```sh
npm install --save-dev systo@beta
npx systo build
```

The package is `systo`; the command is `systo`. The beta is the `beta`
dist-tag, so use `systo@beta` until the first stable release. It needs no
install scripts and no network access beyond the registry. See
[npm/systo/README.md](../npm/systo/README.md).

## Homebrew (macOS and Linux)

```sh
brew install BURN43/tap/systo
```

The formula lives in the tag repository `BURN43/homebrew-tap`, which will
exist at release. It is generated from the release's `SHA256SUMS`; Homebrew accepts
`systo-macos-arm64`, `systo-linux-x64` and `systo-linux-arm64` and runs on
macOS arm64 and Linux. Intel Macs have no prebuilt binary.

## install.sh

```sh
curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh
```

It picks the binary for your OS and CPU, downloads it and `SHA256SUMS` from
the GitHub release, refuses to install if the sha256 doesn't match, and
installs to `~/.local/bin/systo`. No sudo. Options:

```sh
curl -fsSL .../install.sh | sh -s -- --version v0.1.0     # a specific release
curl -fsSL .../install.sh | sh -s -- --prefix /opt/systo   # installs /opt/systo/bin/systo
```

## By hand

Download `systo-<platform>` and `SHA256SUMS` from the
[release page](https://github.com/BURN43/systo/releases), then:

```sh
sha256sum -c --ignore-missing SHA256SUMS   # macOS: shasum -a 256 -c --ignore-missing SHA256SUMS
chmod +x systo-linux-x64 && mv systo-linux-x64 ~/.local/bin/systo
```

On macOS, a binary downloaded with a browser gets a quarantine flag and
Gatekeeper refuses it (the binary is ad-hoc signed, not notarized). Remove the
flag with `xattr -d com.apple.quarantine systo-macos-arm64`. Homebrew and
`install.sh` (curl) don't set the flag.

## Sharing the cache in CI

systo has no remote cache (yet). In CI, keep the local cache between runs with
your CI's cache step, so unchanged packages come from cache on every pipeline.
GitHub Actions:

```yaml
- uses: actions/cache@v4
  with:
    path: .systo/cache
    key: systo-${{ runner.os }}-${{ github.sha }}
    restore-keys: systo-${{ runner.os }}-
- run: |
    curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh
    echo "$HOME/.local/bin" >> "$GITHUB_PATH"
- run: systo run build test lint
```

Each run restores the newest cache from earlier runs, then saves its own. A
cache entry is only reused when all task inputs match, as locally.

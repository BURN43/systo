# Releasing systo

`.github/workflows/release.yml` builds and checks the binaries and packages.
It publishes only for a pushed `v*` tag, and only after a maintainer approves
the `release` environment. Every other run is a dry run.

| Trigger | What happens |
|---|---|
| Pull request touching `release.yml`, `install.sh`, `npm/**` or `test/install.test.sh` | dry run |
| Actions → release → Run workflow (`dry-run` ticked, the default) | dry run |
| Run workflow on a tag with `dry-run` unticked | full release, after approval |
| `git push origin vX.Y.Z` | full release, after approval |

A dry run builds the three binaries, signs the macOS one, writes
`SHA256SUMS`, stages the npm packages (`npm pack --dry-run`), installs each
binary on its own platform with `install.sh` and with npm (`npx systo`), and
uploads everything as workflow artifacts (`release`, `npm-stage`,
`systo-<platform>`). It never creates a release or publishes to npm.

## Jobs

1. **plan** decides `dry-run` and the version (tag without `v`, or
   `0.0.0-dryrun.<run>`).
2. **build** (macos-15, ubuntu-24.04, ubuntu-24.04-arm; native runners, no
   cross-compiling) installs Blood from `.blood-version` and runs
   `blood build "$SYSTO_ENTRY" --release`, then checks the binary and runs
   `systo $SYSTO_SMOKE_ARGS`. macOS: built with `MACOSX_DEPLOYMENT_TARGET=14.4`,
   then `codesign --force --sign - --identifier dev.systo.systo`. Linux:
   `--target <arch>-unknown-linux-musl` with `BLOOD_CPU=generic`; the job fails
   if the binary has a `NEEDED` entry or an interpreter (i.e. is not static).
   On macOS the job also runs `scripts/build-macos-app.sh <version>`, which
   builds the native UI (`SYSTO_UI_ENTRY`, default `checkui.main`), signs
   `systo Compare.app` ad hoc and packs
   `systo-compare-<version>-macos-arm64.dmg`, uploaded as the `macos-app-dmg`
   artifact.
3. **package** writes `SHA256SUMS` (3 binaries + the DMG), runs
   `test/install.test.sh` and the npm tests, stages the npm packages with
   `npm/scripts/stage.mjs`.
4. **verify** (all three platforms) installs from the release files with
   `install.sh` (`file://`) and with npm (`npm/test/e2e.sh`), and compares the
   output with the binary's own.
5. **publish** (tag, not dry run, `release` environment): checks
   `SHA256SUMS` again, `gh release create` with the 3 binaries, the macOS
   DMG and `SHA256SUMS`, then `npm publish --provenance` for the three platform
   packages and then `systo`. A version with a prerelease suffix
   (`v0.1.0-beta.1`) is marked `--prerelease` on GitHub and published to the
   npm `beta` dist-tag, so `latest` stays free for the first stable release.
   If `secrets.NPM_TOKEN` is empty, the npm publish step is skipped with a
   notice; the GitHub release still ships.

## Homebrew formula and tap

The formula template is `packaging/homebrew/systo.rb.tmpl`. After the GitHub
release exists, render it with the real sha256 values from the release's
`SHA256SUMS`:

```sh
sh packaging/homebrew/render.sh vX.Y.Z > Formula/systo.rb
# or from local assets: sh packaging/homebrew/render.sh X.Y.Z file:///path/to/release
```

`render.sh` takes the version (with or without `v`) and an optional base URL
(default `https://github.com/BURN43/systo/releases/download/vX.Y.Z`), checks
that all three binaries have a sha256 in `SHA256SUMS`, and fills in the
version, URL and checksums. `sh packaging/homebrew/test.sh` tests it against
a fake local release.

Users install with:

```sh
brew tap BURN43/tap
brew install systo
```

That needs a tap repository named `BURN43/homebrew-tap` with the rendered
file at `Formula/systo.rb`. **The tap repo does not exist yet**; creating it
and pushing the formula are the owner's steps. After the first push:

```sh
brew update
brew audit --strict --online BURN43/tap/systo   # optional, needs network
brew install BURN43/tap/systo
```

## Building a release locally

`scripts/release-local.sh` builds the binary for the current platform with
the same flags as `release.yml` (macOS: `MACOSX_DEPLOYMENT_TARGET=14.4` and
ad hoc codesign as `dev.systo.systo`; Linux: `BLOOD_CPU=generic` and the musl
target, checked to be static), smoke-tests it and writes
`dist/systo-<target>` plus `dist/SHA256SUMS`. It needs the pinned Blood
toolchain (`~/.blood/bin/blood` works). To stage npm packages locally from
that (one platform):

```sh
node npm/scripts/stage.mjs --version X.Y.Z --dist dist --out npm-stage --allow-missing
```

`sh npm/test/e2e.sh dist/systo-<target> --version` then packs, installs
offline and runs `npx systo`.

On Apple silicon, `sh scripts/build-macos-app.sh [version]` builds the same
`systo Compare.app` and DMG as the release workflow into `dist/` (version
defaults to the built systo's `--version`) and adds the DMG's sha256 to
`dist/SHA256SUMS`. `sh packaging/macos/test.sh` validates the built bundle
(plist, signature, arm64); without a built bundle it only checks the template
and script syntax, which is what `check-local.sh` runs.

## Pre-release checklist

Owner approval is required for every step marked **(owner)**; none of them
can be done by an agent without an explicit go-ahead. GitHub Actions are
currently disabled on the private repository, and npm provenance only works
for public repositories, so the repository has to be public first.

- [ ] **(owner)** Make `BURN43/systo` public and enable Actions
      (Settings → Actions → General).
- [ ] **(owner)** Create the `release` environment (Settings →
      Environments) with the maintainer as required reviewer, limited to
      `v*` tags.
- [ ] **(owner)** Add the `NPM_TOKEN` secret to that environment (an npm
      automation token allowed to publish `systo` and `systo-*`); optional
      for the beta, where npm publish is skipped when it is not set.
- [ ] **(owner)** Reserve the npm names `systo`,
      `systo-darwin-arm64`, `systo-linux-x64`,
      `systo-linux-arm64` (free on 2026-12-28).
- [ ] Locally: `sh scripts/release-local.sh`, `sh test/install.test.sh`,
      `sh packaging/homebrew/test.sh`, `node --test 'npm/test/*.test.mjs'`,
      `sh npm/test/e2e.sh dist/systo-<target> --version` and
      `sh scripts/check-local.sh --quick` (or the full check).
- [ ] Confirm the binary version (`systo --version`) matches the tag
      (`0.1.0-beta.1` today, so `v0.1.0-beta.1`).
- [ ] Run a dry run on the release branch (Actions → release → Run
      workflow, `dry-run` ticked) and check the three `build` logs
      (static check, `file` output, sizes) and the `verify` jobs.
- [ ] **(owner)** Push the tag: `git tag vX.Y.Z && git push origin vX.Y.Z`
      (or run the workflow on the tag with `dry-run` unticked).
- [ ] **(owner)** Approve the `release` environment deployment (this is the
      publish gate).
- [ ] After publish: check the GitHub release has 3 binaries, the macOS
      DMG + `SHA256SUMS`, and
      `curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh`
      works on a clean machine; if `NPM_TOKEN` is set, check that the four npm
      packages are on npm and `npm install -D systo` works.
- [ ] **(owner)** Create `BURN43/homebrew-tap`, add the rendered
      `Formula/systo.rb` (`sh packaging/homebrew/render.sh vX.Y.Z > Formula/systo.rb`),
      push, and check `brew install BURN43/tap/systo`.

`SYSTO_ENTRY` at the top of `release.yml` is the `blood build` entry,
`systo.main` (the `entry` in `systo/package.blood`). Change it there if the
entry moves. `SYSTO_SMOKE_ARGS` is `--version` (prints `0.1.0-beta.1` today).

## What Blood 0.0.25 can build

Sources: `blood build -h`, Blood's `docs/targets.md`, `docs/blood-defaults.md`
and `docs/releasing.md` (anomalyco/blood at 5428bcb), builds of a
`blood new` hello world, and a build of systo itself (T1, `systo.main`) on
macOS, all on 2026-12-28.

| Platform | Choice | Evidence |
|---|---|---|
| macOS arm64 | `aarch64-apple-darwin`, needs only `libSystem` | systo and hello world built and ran on macOS; systo: 1.07 MB, `systo --version` printed `0.1.0`. `otool -L`: only `/usr/lib/libSystem.B.dylib`. Default floor is macOS 15.0 (`minos 15.0`); with `MACOSX_DEPLOYMENT_TARGET=14.4`, `minos 14.4` (Blood refuses lower). `codesign --identifier dev.systo.systo` gives `Signature=adhoc`, `Identifier=dev.systo.systo`; the signed binary ran after `npm pack` + install. |
| Linux arm64 | `aarch64-unknown-linux-musl`, static | Built and ran in an `ubuntu:24.04` arm64 container on Apple silicon (native arch, with `musl-dev`, `clang`; no runner yet): `ELF 64-bit LSB executable, ARM aarch64, statically linked`, no `NEEDED`, 198 KB, ran. |
| Linux x86-64 | `x86_64-unknown-linux-musl`, static | **Unverified**: same target class in Blood's docs ("needs `musl-dev` or `BLOOD_MUSL_SYSROOT`"); first real check is the release workflow's `build` job on ubuntu-24.04. |

Alternative for Linux, if the musl build ever fails for systo: the default
glibc target. The arm64 hello world built that way needs `libc.so.6` and
symbols up to `GLIBC_2.34`, so the floor would be **glibc 2.34** (the
same floor Blood documents for its own release targets: "glibc 2.34 or
newer"). The real floor is the newest `GLIBC_x.y` among systo's symbols:
`objdump -T systo | grep -o 'GLIBC_[0-9.]*' | sort -uV | tail -1`. Building on
ubuntu-24.04 links against its glibc 2.39, and that check is what keeps the
floor honest.

CPU baseline: Blood defaults to `x86-64-v3` (AVX2) on x86-64 and `armv8.2-a`
on Linux arm64. The release sets `BLOOD_CPU=generic` on Linux so the binaries
run on any x86-64 / armv8 CPU. macOS keeps `apple-m1`, which every Apple
silicon Mac has.

systo's only dependency with foreign code is Blood's `walk`, which has no C
sources; its one foreign symbol (`getattrlistbulk`) is Darwin-only.

Not verified yet: that the musl build of the *real* systo works (process
spawning, signals, file watching), its speed compared with a glibc build
(musl's `malloc` is known to be slower; unmeasured for systo), and
the Linux x86-64 build in general. The first dry run answers the build part; parity and benchmarks on the musl binary answer the
rest.

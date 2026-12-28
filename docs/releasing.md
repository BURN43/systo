# Releasing clot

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
binary on its own platform with `install.sh` and with npm (`npx clot`), and
uploads everything as workflow artifacts (`release`, `npm-stage`,
`clot-<platform>`). It never creates a release or publishes to npm.

## Jobs

1. **plan** decides `dry-run` and the version (tag without `v`, or
   `0.0.0-dryrun.<run>`).
2. **build** (macos-15, ubuntu-24.04, ubuntu-24.04-arm; native runners, no
   cross-compiling) installs Blood from `.blood-version` and runs
   `blood build "$CLOT_ENTRY" --release`, then checks the binary and runs
   `clot $CLOT_SMOKE_ARGS`. macOS: built with `MACOSX_DEPLOYMENT_TARGET=14.4`,
   then `codesign --force --sign - --identifier dev.clot.clot`. Linux:
   `--target <arch>-unknown-linux-musl` with `BLOOD_CPU=generic`; the job fails
   if the binary has a `NEEDED` entry or an interpreter (i.e. is not static).
3. **package** writes `SHA256SUMS`, runs `test/install.test.sh` and the npm
   tests, stages the npm packages with `npm/scripts/stage.mjs`.
4. **verify** (all three platforms) installs from the release files with
   `install.sh` (`file://`) and with npm (`npm/test/e2e.sh`), and compares the
   output with the binary's own.
5. **publish** (tag, not dry run, `release` environment): checks
   `SHA256SUMS` again, `gh release create` with the 3 binaries and
   `SHA256SUMS`, then `npm publish --provenance` for the three platform
   packages and then `clot-run`.

## Before the first real release

- `CLOT_ENTRY` at the top of `release.yml` is the `blood build` entry,
  `clot.main` (the `entry` in `clot/package.blood`). Change it there if the
  entry moves. `CLOT_SMOKE_ARGS` is `--version` (prints `0.1.0` today).
- [ ] Run a dry run on `main` (Actions → release → Run workflow) and look at
      the three `build` logs: static check, `file` output, sizes.
- [ ] Create the `release` environment (Settings → Environments) with the
      maintainer as required reviewer, limited to `v*` tags.
- [ ] Add the `NPM_TOKEN` secret to that environment (an npm automation
      token allowed to publish `clot-run` and `clot-run-*`).
- [ ] Reserve the npm names `clot-run`, `clot-run-darwin-arm64`,
      `clot-run-linux-x64`, `clot-run-linux-arm64` (free on 2026-12-28).

Then: `git tag vX.Y.Z && git push origin vX.Y.Z`, approve the run.

## What Blood 0.0.25 can build

Sources: `blood build -h`, Blood's `docs/targets.md`, `docs/blood-defaults.md`
and `docs/releasing.md` (anomalyco/blood at 5428bcb), builds of a
`blood new` hello world, and a build of clot itself (T1, `clot.main`) on
macOS, all on 2026-12-28.

| Platform | Choice | Evidence |
|---|---|---|
| macOS arm64 | `aarch64-apple-darwin`, needs only `libSystem` | clot and hello world built and ran on macOS; clot: 1.07 MB, `clot --version` prints `0.1.0`. `otool -L`: only `/usr/lib/libSystem.B.dylib`. Default floor is macOS 15.0 (`minos 15.0`); with `MACOSX_DEPLOYMENT_TARGET=14.4`, `minos 14.4` (Blood refuses lower). `codesign --identifier dev.clot.clot` gives `Signature=adhoc`, `Identifier=dev.clot.clot`; the signed binary ran after `npm pack` + install. |
| Linux arm64 | `aarch64-unknown-linux-musl`, static | Built and ran in an `ubuntu:24.04` arm64 container on Apple silicon (native arch, with `musl-dev`, `clang`; no runner yet): `ELF 64-bit LSB executable, ARM aarch64, statically linked`, no `NEEDED`, 198 KB, ran. |
| Linux x86-64 | `x86_64-unknown-linux-musl`, static | **Unverified**: same target class in Blood's docs ("needs `musl-dev` or `BLOOD_MUSL_SYSROOT`"); first real check is the release workflow's `build` job on ubuntu-24.04. |

Alternative for Linux, if the musl build ever fails for clot: the default
glibc target. The arm64 hello world built that way needs `libc.so.6` and
symbols up to `GLIBC_2.34`, so the floor would be **glibc 2.34** (the
same floor Blood documents for its own release targets: "glibc 2.34 or
newer"). The real floor is the newest `GLIBC_x.y` among clot's symbols:
`objdump -T clot | grep -o 'GLIBC_[0-9.]*' | sort -uV | tail -1`. Building on
ubuntu-24.04 links against its glibc 2.39, and that check is what keeps the
floor honest.

CPU baseline: Blood defaults to `x86-64-v3` (AVX2) on x86-64 and `armv8.2-a`
on Linux arm64. The release sets `BLOOD_CPU=generic` on Linux so the binaries
run on any x86-64 / armv8 CPU. macOS keeps `apple-m1`, which every Apple
silicon Mac has.

clot's only dependency with foreign code is Blood's `walk`, which has no C
sources; its one foreign symbol (`getattrlistbulk`) is Darwin-only.

Not verified yet: that the musl build of the *real* clot works (process
spawning, signals, file watching), its speed compared with a glibc build
(musl's `malloc` is known to be slower; unmeasured for clot), and
the Linux x86-64 build in general. The first dry run answers the build part; parity and benchmarks on the musl binary answer the
rest.

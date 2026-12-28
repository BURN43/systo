#!/bin/sh
# Build the release binary for this platform the way release.yml does, sign it
# (macOS, ad hoc), smoke-test it and write SHA256SUMS next to it.
#
#   sh scripts/release-local.sh
#
# Output: dist/systo-<target> and dist/SHA256SUMS (override dir with
# SYSTO_RELEASE_OUT). Same flags as .github/workflows/release.yml:
#   macOS: MACOSX_DEPLOYMENT_TARGET=14.4, codesign --sign - --identifier dev.systo.systo
#   Linux: BLOOD_CPU=generic, --target <arch>-unknown-linux-musl (static)
# Needs blood (.blood-version) on PATH or in ~/.blood/bin.
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export PATH="$HOME/.blood/bin:$PATH"

die() { printf 'release-local: error: %s\n' "$*" >&2; exit 1; }
say() { printf 'release-local: %s\n' "$*"; }

want_blood="$(cat .blood-version)"
command -v blood >/dev/null 2>&1 || die "blood not found on PATH (or in ~/.blood/bin)"
got_blood="$(blood --version 2>&1 || true)"
printf '%s\n' "$got_blood" | grep -q "$want_blood" || die "blood $want_blood required, found: $got_blood"

os="$(uname -s)"
arch="$(uname -m)"
triple=""
case "$os/$arch" in
  Darwin/arm64 | Darwin/aarch64) target=macos-arm64 ;;
  Linux/x86_64 | Linux/amd64) target=linux-x64; triple=x86_64-unknown-linux-musl ;;
  Linux/aarch64 | Linux/arm64) target=linux-arm64; triple=aarch64-unknown-linux-musl ;;
  *) die "unsupported platform $os/$arch (prebuilt: macos-arm64, linux-x64, linux-arm64)" ;;
esac

out="${SYSTO_RELEASE_OUT:-$ROOT/dist}"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
binary="$out/systo-$target"

say "building $binary"
if [ "$os" = Darwin ]; then
  MACOSX_DEPLOYMENT_TARGET="${SYSTO_MACOS_MIN:-14.4}" \
    blood build systo.main --release -o "$binary"
  say "signing (ad hoc)"
  codesign --force --sign - --identifier dev.systo.systo "$binary"
  codesign --verify --verbose=2 "$binary"
  otool -l "$binary" | grep -A4 LC_BUILD_VERSION | grep minos || true
else
  BLOOD_CPU=generic blood build systo.main --release --target "$triple" -o "$binary"
  if command -v readelf >/dev/null 2>&1; then
    if readelf -d "$binary" | grep -q NEEDED || readelf -l "$binary" | grep -q INTERP; then
      die "$binary is not static"
    fi
  else
    say "note: readelf not found, skipping the static check"
  fi
fi

out_version="$("$binary" --version)"
printf '%s\n' "$out_version"
[ -n "$out_version" ] || die "binary printed no version"

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}
(
  cd "$out"
  for f in systo-*; do printf '%s  %s\n' "$(sha256_of "$f")" "$f"; done > SHA256SUMS.tmp
  mv SHA256SUMS.tmp SHA256SUMS
  cat SHA256SUMS
)
say "wrote $out/SHA256SUMS"

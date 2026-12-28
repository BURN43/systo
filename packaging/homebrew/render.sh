#!/bin/sh
# Render the Homebrew formula for a release, filling in the version and the
# sha256 of each platform binary from the release's SHA256SUMS.
#
#   sh packaging/homebrew/render.sh VERSION [BASE_URL] > systo.rb
#
# VERSION is X.Y.Z or vX.Y.Z. BASE_URL is where the release assets live
# (default: https://github.com/BURN43/systo/releases/download/vX.Y.Z).
# file:// URLs work, which is how the test runs it. Needs curl.
set -eu

die() { printf 'render-homebrew: error: %s\n' "$*" >&2; exit 1; }
[ $# -ge 1 ] && [ $# -le 2 ] || die "usage: render.sh VERSION [BASE_URL]"

version="${1#v}"
case "$version" in
  [0-9]*.[0-9]*.[0-9]*) ;;
  *) die "version must be semver, got: $1" ;;
esac
base="${2:-https://github.com/BURN43/systo/releases/download/v$version}"
base="${base%/}"

case "$base" in
  https://* | file://*) ;;
  *) die "refusing a non-https base URL: $base" ;;
esac

here="$(cd "$(dirname "$0")" && pwd)"
template="$here/systo.rb.tmpl"
[ -f "$template" ] || die "missing $template"

tmp="$(mktemp -d "${TMPDIR:-/tmp}/systo-homebrew.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT INT TERM

fetch() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --proto '=https,file' -o "$2" "$1"
  elif command -v wget >/dev/null 2>&1; then
    case "$1" in
      https://*) wget --https-only -q -O "$2" "$1" ;;
      *) die "wget cannot fetch $1; need curl" ;;
    esac
  else
    die "need curl or wget"
  fi
}

fetch "$base/SHA256SUMS" "$tmp/SHA256SUMS" || die "could not download $base/SHA256SUMS"

sum_for() {
  s="$(awk -v f="$1" '$2 == f || $2 == "*" f { print $1; exit }' "$tmp/SHA256SUMS")"
  case "$s" in
    *[!0-9a-f]* | "") die "no valid sha256 for $1 in SHA256SUMS" ;;
  esac
  [ "${#s}" -eq 64 ] || die "no valid sha256 for $1 in SHA256SUMS"
  printf '%s' "$s"
}

sha_macos_arm64="$(sum_for systo-macos-arm64)"
sha_linux_x64="$(sum_for systo-linux-x64)"
sha_linux_arm64="$(sum_for systo-linux-arm64)"

awk \
  -v version="$version" \
  -v base="$base" \
  -v sha_macos_arm64="$sha_macos_arm64" \
  -v sha_linux_x64="$sha_linux_x64" \
  -v sha_linux_arm64="$sha_linux_arm64" \
  '{
    gsub(/@VERSION@/, version)
    gsub(/@BASE_URL@/, base)
    gsub(/@SHA256_MACOS_ARM64@/, sha_macos_arm64)
    gsub(/@SHA256_LINUX_X64@/, sha_linux_x64)
    gsub(/@SHA256_LINUX_ARM64@/, sha_linux_arm64)
    print
  }' "$template"

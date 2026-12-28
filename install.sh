#!/bin/sh
# Install systo from GitHub releases. No sudo, no root.
#
#   curl -fsSL https://raw.githubusercontent.com/BURN43/systo/main/install.sh | sh
#   curl -fsSL .../install.sh | sh -s -- --version v0.1.0-beta.1 --prefix "$HOME/.systo"
#
# Options:
#   --version TAG   release tag to install (default: newest release, prereleases included)
#   --prefix DIR    install to DIR/bin/systo (default: ~/.local, i.e. ~/.local/bin/systo)
#   -h, --help      show this help
#
# Environment (mainly for testing):
#   SYSTO_INSTALL_BASE_URL  directory holding the assets and SHA256SUMS
#                          (overrides --version; file:// works)
#   SYSTO_RELEASES_API_URL  releases list JSON used to resolve the default
#                           (file:// works)
#   SYSTO_UNAME_S, SYSTO_UNAME_M  override `uname -s` / `uname -m`
set -eu

REPO="BURN43/systo"

say() { printf 'systo-install: %s\n' "$*"; }
die() { printf 'systo-install: error: %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
usage: install.sh [--version TAG] [--prefix DIR]
  --version TAG   release tag to install (default: newest release, prereleases included)
  --prefix DIR    install to DIR/bin/systo (default: ~/.local)
Verifies the download against the release's SHA256SUMS. Needs no sudo.
EOF
}

# detect_target: prints macos-arm64, linux-x64 or linux-arm64; fails otherwise.
detect_target() {
  os="${SYSTO_UNAME_S:-$(uname -s)}"
  arch="${SYSTO_UNAME_M:-$(uname -m)}"
  # An x86-64 shell under Rosetta on Apple silicon still gets the arm64 binary.
  if [ -z "${SYSTO_UNAME_M:-}" ] && [ "$os/$arch" = Darwin/x86_64 ] &&
     [ "$(sysctl -n sysctl.proc_translated 2>/dev/null)" = 1 ]; then
    arch=arm64
  fi
  case "$os/$arch" in
    Darwin/arm64 | Darwin/aarch64) echo macos-arm64 ;;
    Linux/x86_64 | Linux/amd64) echo linux-x64 ;;
    Linux/aarch64 | Linux/arm64) echo linux-arm64 ;;
    *) return 1 ;;
  esac
}

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  elif command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1
  else die "need sha256sum or shasum to verify the download"; fi
}

fetch() { # fetch URL FILE
  case "$1" in
    https://* | file://*) ;;
    *) die "refusing to download over an insecure URL: $1" ;;
  esac
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --proto '=https,file' -o "$2" "$1"
  elif command -v wget >/dev/null 2>&1; then
    case "$1" in
      https://*) wget --https-only -q -O "$2" "$1" ;;
      *) die "wget cannot fetch $1; need curl for local file:// installs" ;;
    esac
  else die "need curl or wget"; fi
}

main() {
  version=""
  prefix="${HOME:?HOME is not set}/.local"
  while [ $# -gt 0 ]; do
    case "$1" in
      --version) [ $# -ge 2 ] || die "--version needs a value"; version="$2"; shift 2 ;;
      --version=*) version="${1#*=}"; shift ;;
      --prefix) [ $# -ge 2 ] || die "--prefix needs a value"; prefix="$2"; shift 2 ;;
      --prefix=*) prefix="${1#*=}"; shift ;;
      -h | --help) usage; exit 0 ;;
      *) die "unknown option: $1 (see --help)" ;;
    esac
  done

  target="$(detect_target)" ||
    die "unsupported platform: ${SYSTO_UNAME_S:-$(uname -s)}/${SYSTO_UNAME_M:-$(uname -m)} (prebuilt: macOS arm64, Linux x86-64, Linux arm64)"
  asset="systo-$target"

  tmp="$(mktemp -d "${TMPDIR:-/tmp}/systo-install.XXXXXX")"
  trap 'rm -rf "$tmp"' EXIT INT TERM

  if [ -n "${SYSTO_INSTALL_BASE_URL:-}" ]; then
    base="$SYSTO_INSTALL_BASE_URL"
  else
    if [ -z "$version" ]; then
      # /releases/latest skips prereleases, so pick the first listed release.
      api="${SYSTO_RELEASES_API_URL:-https://api.github.com/repos/$REPO/releases?per_page=1}"
      fetch "$api" "$tmp/releases.json" || die "could not resolve the latest release from $api"
      version="$(sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$tmp/releases.json" | head -n 1)"
      [ -n "$version" ] || die "no release tag found in $api"
      say "latest release is $version"
    fi
    base="https://github.com/$REPO/releases/download/$version"
  fi

  say "downloading $asset from $base"
  fetch "$base/SHA256SUMS" "$tmp/SHA256SUMS" || die "could not download $base/SHA256SUMS"
  fetch "$base/$asset" "$tmp/$asset" || die "could not download $base/$asset"

  expected="$(awk -v f="$asset" '$2 == f || $2 == "*" f { print $1; exit }' "$tmp/SHA256SUMS")"
  [ -n "$expected" ] || die "no checksum for $asset in SHA256SUMS"
  actual="$(sha256_of "$tmp/$asset")"
  [ "$expected" = "$actual" ] || die "checksum mismatch for $asset: expected $expected, got $actual"
  say "sha256 ok ($actual)"

  bindir="$prefix/bin"
  mkdir -p "$bindir"
  chmod 755 "$tmp/$asset"
  # Copy next to the destination, then rename: an existing systo is replaced atomically or not at all.
  cp "$tmp/$asset" "$bindir/.systo.tmp.$$"
  mv -f "$bindir/.systo.tmp.$$" "$bindir/systo"
  say "installed $bindir/systo"

  case ":${PATH:-}:" in
    *":$bindir:"*) ;;
    *) say "note: $bindir is not on your PATH; add it, e.g.: export PATH=\"$bindir:\$PATH\"" ;;
  esac
}

main "$@"

#!/bin/sh
# Tests for the macOS app bundle. Cheap by default: validates the Info.plist
# template and the build script syntax. If dist/systo Compare.app exists (or a
# path is passed), also validates the built bundle.
#
#   sh packaging/macos/test.sh ["path/to/systo Compare.app"]
set -eu

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PLIST="$ROOT/packaging/macos/Info.plist"

if [ "$(uname -s)" != Darwin ]; then
  echo "skip: macOS app tests need macOS (found $(uname -s))"
  exit 0
fi

fail() { echo "FAIL $*" >&2; exit 1; }
want_plist() {
  got="$(plutil -extract "$2" raw -o - "$1" 2>/dev/null)" || fail "$1: missing key $2"
  [ "$got" = "$3" ] || fail "$1: $2 is '$got', expected '$3'"
}

# --- Info.plist template ---
plutil -lint "$PLIST" >/dev/null || fail "Info.plist template is not valid"
want_plist "$PLIST" CFBundleIdentifier dev.systo.compare
want_plist "$PLIST" CFBundleName "systo Compare"
want_plist "$PLIST" CFBundleDisplayName "systo Compare"
want_plist "$PLIST" CFBundleExecutable systo-compare
want_plist "$PLIST" CFBundlePackageType APPL
want_plist "$PLIST" CFBundleShortVersionString __SHORT_VERSION__
want_plist "$PLIST" CFBundleVersion __SHORT_VERSION__
want_plist "$PLIST" SystoReleaseVersion __VERSION__
want_plist "$PLIST" LSMinimumSystemVersion 14.4
want_plist "$PLIST" NSHighResolutionCapable true
want_plist "$PLIST" LSApplicationCategoryType public.app-category.developer-tools

# --- scripts ---
sh -n "$ROOT/scripts/build-macos-app.sh"
# Prerelease version: numeric short version, full string in SystoReleaseVersion.
WORK="$(mktemp -d "${TMPDIR:-/tmp}/systo-macos-test.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT INT TERM
sh "$ROOT/scripts/build-macos-app.sh" --render-plist v0.1.0-beta.1 > "$WORK/Info.plist"
plutil -lint "$WORK/Info.plist" >/dev/null || fail "rendered prerelease Info.plist is not valid"
want_plist "$WORK/Info.plist" CFBundleShortVersionString 0.1.0
want_plist "$WORK/Info.plist" CFBundleVersion 0.1.0
want_plist "$WORK/Info.plist" SystoReleaseVersion 0.1.0-beta.1
if grep -q '__[A-Z_]*__' "$WORK/Info.plist"; then fail "placeholder left in rendered prerelease Info.plist"; fi
[ -f "$ROOT/packaging/macos/AppIcon.png" ] || fail "AppIcon.png missing"
python3 -c 'import sys; d=open(sys.argv[1], "rb").read(24); assert d[:8] == b"\x89PNG\r\n\x1a\n" and int.from_bytes(d[16:20], "big") == 1024 and int.from_bytes(d[20:24], "big") == 1024' \
  "$ROOT/packaging/macos/AppIcon.png" || fail "AppIcon.png is not a 1024x1024 PNG"

# --- built bundle (optional) ---
app="${1:-}"
if [ -z "$app" ]; then
  app="$ROOT/dist/systo Compare.app"
  if [ ! -d "$app" ]; then
    echo "ok: template and scripts (bundle not built, skipped)"
    exit 0
  fi
fi
[ -d "$app" ] || fail "$app not found"
c="$app/Contents"
for f in Contents/Info.plist Contents/PkgInfo Contents/MacOS/systo-compare Contents/MacOS/systo \
         Contents/Resources/AppIcon.icns Contents/Resources/LICENSE Contents/Resources/THIRD-PARTY-NOTICES.md; do
  [ -f "$c/${f#Contents/}" ] || fail "missing $f"
done
[ -x "$c/MacOS/systo-compare" ] && [ -x "$c/MacOS/systo" ] || fail "executables are not executable"
[ "$(cat "$c/PkgInfo")" = "APPL????" ] || fail "PkgInfo is not APPL????"
plutil -lint "$c/Info.plist" >/dev/null || fail "bundle Info.plist is not valid"
want_plist "$c/Info.plist" CFBundleIdentifier dev.systo.compare
want_plist "$c/Info.plist" CFBundleExecutable systo-compare
want_plist "$c/Info.plist" LSMinimumSystemVersion 14.4
ver="$(plutil -extract CFBundleShortVersionString raw -o - "$c/Info.plist")"
printf '%s\n' "$ver" | grep -Eq '^[0-9]+(\.[0-9]+)*$' || fail "CFBundleShortVersionString is not numeric: $ver"
[ "$(plutil -extract CFBundleVersion raw -o - "$c/Info.plist")" = "$ver" ] || fail "CFBundleVersion differs from short version"
full="$(plutil -extract SystoReleaseVersion raw -o - "$c/Info.plist" 2>/dev/null || true)"
[ -n "$full" ] && [ "$full" != "__VERSION__" ] || fail "SystoReleaseVersion missing or placeholder not filled"
for b in "$c/MacOS/systo" "$c/MacOS/systo-compare"; do
  file "$b" | grep -q 'arm64' || fail "$b is not arm64"
  codesign --verify --strict "$b" || fail "$b signature invalid"
done
codesign --verify --strict --deep "$app" || fail "bundle signature invalid"
codesign -dv "$c/MacOS/systo" 2>&1 | grep -q 'Identifier=dev.systo.systo' || fail "inner systo identifier is not dev.systo.systo"
[ -n "$("$c/MacOS/systo" --version)" ] || fail "systo --version printed nothing"
echo "ok: $app (version $ver)"

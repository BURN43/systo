#!/bin/sh
# Tests for the macOS app bundle. Cheap by default: validates the Info.plist
# template and the build script syntax. If dist/hemo Compare.app exists (or a
# path is passed), also validates the built bundle.
#
#   sh packaging/macos/test.sh ["path/to/hemo Compare.app"]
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
want_plist "$PLIST" CFBundleIdentifier dev.hemo.compare
want_plist "$PLIST" CFBundleName "hemo Compare"
want_plist "$PLIST" CFBundleDisplayName "hemo Compare"
want_plist "$PLIST" CFBundleExecutable hemo-compare
want_plist "$PLIST" CFBundlePackageType APPL
want_plist "$PLIST" CFBundleShortVersionString __VERSION__
want_plist "$PLIST" CFBundleVersion __VERSION__
want_plist "$PLIST" LSMinimumSystemVersion 14.4
want_plist "$PLIST" NSHighResolutionCapable true
want_plist "$PLIST" LSApplicationCategoryType public.app-category.developer-tools

# --- scripts ---
sh -n "$ROOT/scripts/build-macos-app.sh"
[ -f "$ROOT/packaging/macos/AppIcon.png" ] || fail "AppIcon.png missing"
python3 -c 'import sys; d=open(sys.argv[1], "rb").read(24); assert d[:8] == b"\x89PNG\r\n\x1a\n" and int.from_bytes(d[16:20], "big") == 1024 and int.from_bytes(d[20:24], "big") == 1024' \
  "$ROOT/packaging/macos/AppIcon.png" || fail "AppIcon.png is not a 1024x1024 PNG"

# --- built bundle (optional) ---
app="${1:-}"
if [ -z "$app" ]; then
  app="$ROOT/dist/hemo Compare.app"
  if [ ! -d "$app" ]; then
    echo "ok: template and scripts (bundle not built, skipped)"
    exit 0
  fi
fi
[ -d "$app" ] || fail "$app not found"
c="$app/Contents"
for f in Contents/Info.plist Contents/PkgInfo Contents/MacOS/hemo-compare Contents/MacOS/hemo \
         Contents/Resources/AppIcon.icns Contents/Resources/LICENSE Contents/Resources/THIRD-PARTY-NOTICES.md; do
  [ -f "$c/${f#Contents/}" ] || fail "missing $f"
done
[ -x "$c/MacOS/hemo-compare" ] && [ -x "$c/MacOS/hemo" ] || fail "executables are not executable"
[ "$(cat "$c/PkgInfo")" = "APPL????" ] || fail "PkgInfo is not APPL????"
plutil -lint "$c/Info.plist" >/dev/null || fail "bundle Info.plist is not valid"
want_plist "$c/Info.plist" CFBundleIdentifier dev.hemo.compare
want_plist "$c/Info.plist" CFBundleExecutable hemo-compare
want_plist "$c/Info.plist" LSMinimumSystemVersion 14.4
ver="$(plutil -extract CFBundleShortVersionString raw -o - "$c/Info.plist")"
[ -n "$ver" ] && [ "$ver" != "__VERSION__" ] || fail "version placeholder not filled"
[ "$(plutil -extract CFBundleVersion raw -o - "$c/Info.plist")" = "$ver" ] || fail "CFBundleVersion differs from short version"
for b in "$c/MacOS/hemo" "$c/MacOS/hemo-compare"; do
  file "$b" | grep -q 'arm64' || fail "$b is not arm64"
  codesign --verify --strict "$b" || fail "$b signature invalid"
done
codesign --verify --strict --deep "$app" || fail "bundle signature invalid"
codesign -dv "$c/MacOS/hemo" 2>&1 | grep -q 'Identifier=dev.hemo.hemo' || fail "inner hemo identifier is not dev.hemo.hemo"
[ -n "$("$c/MacOS/hemo" --version)" ] || fail "hemo --version printed nothing"
echo "ok: $app (version $ver)"

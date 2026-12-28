#!/bin/sh
# Tests for the macOS app bundle. Cheap by default: validates the Info.plist
# template and the build script syntax. If dist/clot Compare.app exists (or a
# path is passed), also validates the built bundle.
#
#   sh packaging/macos/test.sh ["path/to/clot Compare.app"]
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
want_plist "$PLIST" CFBundleIdentifier dev.clot.compare
want_plist "$PLIST" CFBundleName "clot Compare"
want_plist "$PLIST" CFBundleDisplayName "clot Compare"
want_plist "$PLIST" CFBundleExecutable clot-compare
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
  app="$ROOT/dist/clot Compare.app"
  if [ ! -d "$app" ]; then
    echo "ok: template and scripts (bundle not built, skipped)"
    exit 0
  fi
fi
[ -d "$app" ] || fail "$app not found"
c="$app/Contents"
for f in Contents/Info.plist Contents/PkgInfo Contents/MacOS/clot-compare Contents/MacOS/clot \
         Contents/Resources/AppIcon.icns Contents/Resources/LICENSE Contents/Resources/THIRD-PARTY-NOTICES.md; do
  [ -f "$c/${f#Contents/}" ] || fail "missing $f"
done
[ -x "$c/MacOS/clot-compare" ] && [ -x "$c/MacOS/clot" ] || fail "executables are not executable"
[ "$(cat "$c/PkgInfo")" = "APPL????" ] || fail "PkgInfo is not APPL????"
plutil -lint "$c/Info.plist" >/dev/null || fail "bundle Info.plist is not valid"
want_plist "$c/Info.plist" CFBundleIdentifier dev.clot.compare
want_plist "$c/Info.plist" CFBundleExecutable clot-compare
want_plist "$c/Info.plist" LSMinimumSystemVersion 14.4
ver="$(plutil -extract CFBundleShortVersionString raw -o - "$c/Info.plist")"
[ -n "$ver" ] && [ "$ver" != "__VERSION__" ] || fail "version placeholder not filled"
[ "$(plutil -extract CFBundleVersion raw -o - "$c/Info.plist")" = "$ver" ] || fail "CFBundleVersion differs from short version"
for b in "$c/MacOS/clot" "$c/MacOS/clot-compare"; do
  file "$b" | grep -q 'arm64' || fail "$b is not arm64"
  codesign --verify --strict "$b" || fail "$b signature invalid"
done
codesign --verify --strict --deep "$app" || fail "bundle signature invalid"
codesign -dv "$c/MacOS/clot" 2>&1 | grep -q 'Identifier=dev.clot.clot' || fail "inner clot identifier is not dev.clot.clot"
[ -n "$("$c/MacOS/clot" --version)" ] || fail "clot --version printed nothing"
echo "ok: $app (version $ver)"

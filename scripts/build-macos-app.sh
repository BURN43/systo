#!/bin/sh
# Build the macOS app "systo Compare" (native UI + systo next to it) and pack it
# as a DMG, the same way release.yml does on the macos runner.
#
#   sh scripts/build-macos-app.sh [version]
#
# Version defaults to the built systo's `--version`. Output:
#   dist/systo Compare.app
#   dist/systo-compare-<version>-macos-arm64.dmg
#   dist/SHA256SUMS (the DMG's line is created or replaced)
# Needs blood (.blood-version) on PATH or in ~/.blood/bin, plus sips, iconutil,
# plutil, codesign, ditto and hdiutil. Apple silicon only.
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export PATH="$HOME/.blood/bin:$PATH"

# Entry for the UI app; change it here if ui/package.blood's entry moves.
UI_DIR="$ROOT/ui"
UI_ENTRY="${SYSTO_UI_ENTRY:-checkui.main}"
SYSTO_MACOS_MIN="${SYSTO_MACOS_MIN:-14.4}"

die() { printf 'build-macos-app: error: %s\n' "$*" >&2; exit 1; }
say() { printf 'build-macos-app: %s\n' "$*"; }

# Apple requires a numeric CFBundleShortVersionString; the full string goes in SystoReleaseVersion.
render_plist() { # render_plist VERSION
  full="${1#v}"; short="${full%%-*}"
  sed -e "s/__SHORT_VERSION__/$short/g" -e "s/__VERSION__/$full/g" "$ROOT/packaging/macos/Info.plist"
}

if [ "${1:-}" = "--render-plist" ]; then
  [ $# -eq 2 ] || die "usage: build-macos-app.sh --render-plist VERSION"
  render_plist "$2"
  exit 0
fi

[ "$(uname -s)" = Darwin ] || die "macOS only (found $(uname -s))"
[ "$(uname -m)" = arm64 ] || die "Apple silicon only (found $(uname -m))"

want_blood="$(cat .blood-version)"
command -v blood >/dev/null 2>&1 || die "blood not found on PATH (or in ~/.blood/bin)"
got_blood="$(blood --version 2>&1 || true)"
printf '%s\n' "$got_blood" | grep -q "$want_blood" || die "blood $want_blood required, found: $got_blood"

version="${1:-}"
version="${version#v}"
out="$ROOT/dist"
app="$out/systo Compare.app"
macos="$app/Contents/MacOS"
resources="$app/Contents/Resources"
mkdir -p "$out"

work="$(mktemp -d "${TMPDIR:-/tmp}/systo-macos-app.XXXXXX")"
trap 'rm -rf "$work"' EXIT INT TERM

say "building dist/systo Compare.app"
rm -rf "$app"
mkdir -p "$macos" "$resources"

MACOSX_DEPLOYMENT_TARGET="$SYSTO_MACOS_MIN" \
  blood build systo.main --release -o "$macos/systo"
out_version="$("$macos/systo" --version)"
[ -n "$out_version" ] || die "systo printed no version"
[ -n "$version" ] || version="$out_version"
say "version $version"

(cd "$UI_DIR" && MACOSX_DEPLOYMENT_TARGET="$SYSTO_MACOS_MIN" \
  blood build "$UI_ENTRY" --release -o "$macos/systo-compare")
[ -x "$macos/systo-compare" ] || die "UI build produced no executable $macos/systo-compare"

# Info.plist with the version filled in.
render_plist "$version" > "$app/Contents/Info.plist"
plutil -lint "$app/Contents/Info.plist"
printf 'APPL????' > "$app/Contents/PkgInfo"

# Icon: generate .icns from the committed PNG.
iconset="$work/AppIcon.iconset"
mkdir -p "$iconset"
for px in 16 32 128 256 512; do
  sips -z "$px" "$px" packaging/macos/AppIcon.png --out "$iconset/icon_${px}x${px}.png" >/dev/null
  sips -z "$((px * 2))" "$((px * 2))" packaging/macos/AppIcon.png --out "$iconset/icon_${px}x${px}@2x.png" >/dev/null
done
iconutil -c icns "$iconset" -o "$resources/AppIcon.icns"

cp LICENSE "$resources/LICENSE"
cp THIRD-PARTY-NOTICES.md "$resources/THIRD-PARTY-NOTICES.md"

# Bundled font files (IBM Plex Mono, Anton) with their OFL licenses.
mkdir -p "$resources/fonts"
cp "$UI_DIR"/fonts/*.ttf "$resources/fonts/"
cp "$UI_DIR"/fonts/OFL-*.txt "$resources/fonts/"

# Ad hoc signing, after every file is in place. `--deep` re-signs the inner systo
# with a hash identifier, so sign it again as dev.systo.systo and re-seal the bundle
# (no --deep) to keep both the identifier and `--verify --strict --deep`.
codesign --force --deep --sign - --timestamp=none "$app"
codesign --force --sign - --identifier dev.systo.systo --timestamp=none "$macos/systo"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict --deep --verbose=2 "$app"

# DMG: the app, an Applications symlink and a short readme.
stage="$work/dmg"
mkdir -p "$stage"
ditto "$app" "$stage/systo Compare.app"
ln -s /Applications "$stage/Applications"
cat > "$stage/README.txt" <<'EOF'
Drag systo Compare to Applications. First open: right-click → Open, because the app is ad-hoc signed, not notarized. Needs Turborepo installed (`npm i -g turbo`) to compare.
EOF

dmg="$out/systo-compare-$version-macos-arm64.dmg"
say "creating dist/$(basename "$dmg")"
hdiutil create -volname "systo Compare" -srcfolder "$stage" -ov -format UDZO "$dmg" >/dev/null

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}
name="$(basename "$dmg")"
sums="$out/SHA256SUMS"
if [ -f "$sums" ]; then
  grep -v "  $name\$" "$sums" > "$work/SHA256SUMS" || true
else
  : > "$work/SHA256SUMS"
fi
printf '%s  %s\n' "$(sha256_of "$dmg")" "$name" >> "$work/SHA256SUMS"
mv "$work/SHA256SUMS" "$sums"
say "wrote $dmg"
say "wrote $sums"

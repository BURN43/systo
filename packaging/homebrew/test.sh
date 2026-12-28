#!/bin/sh
# Tests for the Homebrew formula renderer, against a local file:// release.
# Usage: sh packaging/homebrew/test.sh
set -eu

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
RENDER="$ROOT/packaging/homebrew/render.sh"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/systo-homebrew-test.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT INT TERM

fail() { echo "FAIL $*" >&2; exit 1; }
sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

REL="$WORK/release"
mkdir -p "$REL"
for t in macos-arm64 linux-x64 linux-arm64; do
  printf '#!/bin/sh\necho "fake systo %s"\n' "$t" > "$REL/systo-$t"
  chmod +x "$REL/systo-$t"
done
(cd "$REL" && for f in systo-*; do printf '%s  %s\n' "$(sha256 "$f")" "$f"; done > SHA256SUMS)

sh "$RENDER" v0.1.0 "file://$REL" > "$WORK/systo.rb"
for t in macos-arm64 linux-x64 linux-arm64; do
  sum="$(sha256 "$REL/systo-$t")"
  grep -q "$sum" "$WORK/systo.rb" || fail "systo-$t sha256 missing from formula"
done
grep -q 'version "0.1.0"' "$WORK/systo.rb" || fail "version not filled in"
grep -q "url \"file://$REL/systo-macos-arm64\"" "$WORK/systo.rb" || fail "base URL not filled in"
if grep -q '@[A-Z_]*@' "$WORK/systo.rb"; then fail "placeholder left in formula"; fi

# Prerelease versions keep the full string in `version`.
sh "$RENDER" v0.1.0-beta.1 "file://$REL" > "$WORK/prerelease.rb"
grep -q 'version "0.1.0-beta.1"' "$WORK/prerelease.rb" || fail "prerelease version not filled in"
[ "$(grep -c '^  version "0.1.0-beta.1"$' "$WORK/prerelease.rb")" -eq 1 ] || fail "prerelease version appears more than once"
if grep -q '@[A-Z_]*@' "$WORK/prerelease.rb"; then fail "placeholder left in prerelease formula"; fi

# A missing binary in SHA256SUMS is refused.
grep -v 'systo-linux-x64$' "$REL/SHA256SUMS" > "$REL/SHA256SUMS.tmp"
mv "$REL/SHA256SUMS.tmp" "$REL/SHA256SUMS"
if sh "$RENDER" 0.1.0 "file://$REL" > "$WORK/bad.rb" 2> "$WORK/bad.err"; then
  fail "missing checksum was accepted"
fi
grep -q 'systo-linux-x64' "$WORK/bad.err" || fail "error does not name the missing asset"

echo "PASS homebrew render"

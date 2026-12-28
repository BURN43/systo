#!/bin/sh
# Tests for the Homebrew formula renderer, against a local file:// release.
# Usage: sh packaging/homebrew/test.sh
set -eu

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
RENDER="$ROOT/packaging/homebrew/render.sh"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/hemo-homebrew-test.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT INT TERM

fail() { echo "FAIL $*" >&2; exit 1; }
sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

REL="$WORK/release"
mkdir -p "$REL"
for t in macos-arm64 linux-x64 linux-arm64; do
  printf '#!/bin/sh\necho "fake hemo %s"\n' "$t" > "$REL/hemo-$t"
  chmod +x "$REL/hemo-$t"
done
(cd "$REL" && for f in hemo-*; do printf '%s  %s\n' "$(sha256 "$f")" "$f"; done > SHA256SUMS)

sh "$RENDER" v0.1.0 "file://$REL" > "$WORK/hemo.rb"
for t in macos-arm64 linux-x64 linux-arm64; do
  sum="$(sha256 "$REL/hemo-$t")"
  grep -q "$sum" "$WORK/hemo.rb" || fail "hemo-$t sha256 missing from formula"
done
grep -q 'version "0.1.0"' "$WORK/hemo.rb" || fail "version not filled in"
grep -q "url \"file://$REL/hemo-macos-arm64\"" "$WORK/hemo.rb" || fail "base URL not filled in"
if grep -q '@[A-Z_]*@' "$WORK/hemo.rb"; then fail "placeholder left in formula"; fi

# A missing binary in SHA256SUMS is refused.
grep -v 'hemo-linux-x64$' "$REL/SHA256SUMS" > "$REL/SHA256SUMS.tmp"
mv "$REL/SHA256SUMS.tmp" "$REL/SHA256SUMS"
if sh "$RENDER" 0.1.0 "file://$REL" > "$WORK/bad.rb" 2> "$WORK/bad.err"; then
  fail "missing checksum was accepted"
fi
grep -q 'hemo-linux-x64' "$WORK/bad.err" || fail "error does not name the missing asset"

echo "PASS homebrew render"

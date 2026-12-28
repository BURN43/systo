#!/bin/sh
# End to end: stage -> npm pack -> npm install the tarballs offline -> npx hemo.
#
#   sh npm/test/e2e.sh PATH/TO/BINARY [ARGS...]
#
# Passes when `npx hemo ARGS` prints exactly what `BINARY ARGS` prints.
# BINARY stands in for hemo on this machine's platform (before the real hemo
# exists, any program, e.g. a Blood hello world). Nothing touches the registry:
# install runs with --offline, so the other platforms' optional packages are
# skipped, as they are for users on this platform.
set -eu
[ $# -ge 1 ] || { echo "usage: e2e.sh BINARY [ARGS...]" >&2; exit 2; }
bin="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
shift
expected="$("$bin" "$@")"

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
case "$(uname -s)/$(uname -m)" in
  Darwin/arm64) target=macos-arm64; pkg=hemo-darwin-arm64 ;;
  Linux/x86_64) target=linux-x64; pkg=hemo-linux-x64 ;;
  Linux/aarch64) target=linux-arm64; pkg=hemo-linux-arm64 ;;
  *) echo "unsupported host" >&2; exit 2 ;;
esac

W="$(mktemp -d "${TMPDIR:-/tmp}/hemo-npm-e2e.XXXXXX")"
trap 'rm -rf "$W"' EXIT
mkdir -p "$W/dist" "$W/tgz" "$W/app"
cp "$bin" "$W/dist/hemo-$target"
(cd "$W/dist" && if command -v sha256sum >/dev/null; then sha256sum "hemo-$target"; else shasum -a 256 "hemo-$target"; fi) > "$W/dist/SHA256SUMS"

node "$ROOT/npm/scripts/stage.mjs" --version 0.0.1-e2e --dist "$W/dist" --out "$W/stage" --allow-missing
(cd "$W/stage/$pkg" && npm pack --silent --pack-destination "$W/tgz" >/dev/null)
(cd "$W/stage/hemo" && npm pack --silent --pack-destination "$W/tgz" >/dev/null)
ls "$W/tgz"

echo "-- tarball mode of bin/hemo:"
tar -tvzf "$W/tgz/$pkg-0.0.1-e2e.tgz" package/bin/hemo

cd "$W/app"
printf '{ "name": "e2e-app", "private": true }\n' > package.json
npm install --offline --no-audit --no-fund --ignore-scripts \
  "$W/tgz/$pkg-0.0.1-e2e.tgz" "$W/tgz/hemo-0.0.1-e2e.tgz"

echo "-- npx hemo $*"
out="$(npx --offline hemo "$@")"
echo "$out"
[ "$out" = "$expected" ] || { printf 'FAIL: want\n%s\n' "$expected" >&2; exit 1; }

echo "-- exit code is passed through"
set +e
HEMO_BINARY=/bin/sh npx --offline hemo -c 'exit 7'
rc=$?
set -e
[ "$rc" = 7 ] || { echo "FAIL: exit code $rc, want 7" >&2; exit 1; }

echo "PASS"

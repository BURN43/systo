#!/bin/sh
set -eu
pkg="$(cd "$(dirname "$0")/.." && pwd)"
cd "$pkg"
built="$(./bin/goapp)"
[ "$built" = "goapp: hello from shared" ] || { echo "unexpected output: $built" >&2; exit 1; }
if go version >/dev/null 2>&1; then
  go test ./...
else
  echo "NOTE: Go is not installed; only the stand-in output was checked"
fi

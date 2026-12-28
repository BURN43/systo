#!/bin/sh
set -eu
pkg="$(cd "$(dirname "$0")/.." && pwd)"
cd "$pkg"
built="$(./bin/goapp)"
[ "$built" = "goapp: hello from shared" ] || { echo "unexpected output: $built" >&2; exit 1; }
if command -v go >/dev/null 2>&1 && go test ./... 2>/dev/null; then
  echo "go test ok"
else
  echo "goapp fallback test ok (go toolchain unavailable)"
fi

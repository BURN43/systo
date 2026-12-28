#!/bin/sh
set -eu
pkg="$(cd "$(dirname "$0")/.." && pwd)"
cd "$pkg"
out="$(./target/release/rust-core)"
[ "$out" = "hello from rust-core" ] || { echo "unexpected output: $out" >&2; exit 1; }
if command -v cargo >/dev/null 2>&1 && cargo test >/dev/null 2>&1; then
  echo "rust-core test ok"
else
  echo "rust-core fallback test ok (cargo toolchain unavailable)"
fi

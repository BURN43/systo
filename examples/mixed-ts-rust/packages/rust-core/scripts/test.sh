#!/bin/sh
set -eu
pkg="$(cd "$(dirname "$0")/.." && pwd)"
cd "$pkg"
out="$(./target/release/rust-core)"
[ "$out" = "hello from rust-core" ] || { echo "unexpected output: $out" >&2; exit 1; }
if rustc --version >/dev/null 2>&1; then
  cargo test --quiet
  echo "rust-core test ok"
else
  echo "NOTE: no usable Rust toolchain; only the stand-in output was checked"
fi

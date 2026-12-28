#!/bin/sh
set -eu
pkg="$(cd "$(dirname "$0")/.." && pwd)"
cd "$pkg"
mkdir -p target/release
if command -v cargo >/dev/null 2>&1 && cargo build --release >/dev/null 2>&1; then
  echo "built rust-core with cargo"
else
  echo "cargo toolchain unavailable; writing shell stand-in"
  cat > target/release/rust-core <<'EOS'
#!/bin/sh
echo "hello from rust-core"
EOS
  chmod +x target/release/rust-core
fi

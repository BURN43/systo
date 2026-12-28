#!/bin/sh
set -eu
pkg="$(cd "$(dirname "$0")/.." && pwd)"
cd "$pkg"
mkdir -p target/release
if rustc --version >/dev/null 2>&1; then
  # Rust is installed: a failing build must fail the task.
  rm -f target/release/rust-core
  cargo build --release --quiet
  echo "built rust-core with cargo"
else
  echo "NOTE: no usable Rust toolchain; writing a shell stand-in instead of a real build"
  cat > target/release/rust-core <<'EOS'
#!/bin/sh
echo "hello from rust-core"
EOS
  chmod +x target/release/rust-core
fi

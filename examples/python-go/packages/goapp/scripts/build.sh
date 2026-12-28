#!/bin/sh
set -eu
pkg="$(cd "$(dirname "$0")/.." && pwd)"
cd "$pkg"
mkdir -p bin
shared="$(cat ../shared/dist/greeting.txt)"
if command -v go >/dev/null 2>&1 && go build -o bin/goapp . 2>/dev/null; then
  echo "built bin/goapp with go"
else
  echo "go toolchain unavailable; writing shell stand-in"
  cat > bin/goapp <<EOS
#!/bin/sh
echo "goapp: $shared"
EOS
  chmod +x bin/goapp
fi
printf 'goapp: %s\n' "$shared" > bin/greeting.txt

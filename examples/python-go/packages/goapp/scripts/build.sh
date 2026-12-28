#!/bin/sh
set -eu
pkg="$(cd "$(dirname "$0")/.." && pwd)"
cd "$pkg"
mkdir -p bin
shared="$(cat ../shared/dist/greeting.txt)"
if go version >/dev/null 2>&1; then
  # Go is installed: a failing build must fail the task.
  rm -f bin/goapp
  go build -o bin/goapp .
  echo "built bin/goapp with go"
else
  echo "NOTE: Go is not installed; writing a shell stand-in instead of a real build"
  cat > bin/goapp <<EOS
#!/bin/sh
echo "goapp: $shared"
EOS
  chmod +x bin/goapp
fi
printf 'goapp: %s\n' "$shared" > bin/greeting.txt

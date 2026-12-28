#!/bin/sh
# Reproduce every benchmark number in bench/RESULTS.md.
#
#   sh bench/run.sh
#
# Reads public monorepos from a local data directory (default
# ~/Downloads/clot-testdata, override with HEMO_BENCH_DATA), copies each into bench/.work, and never modifies the
# originals. Every build and timed run is under `nice -n 19`, one at a time.
# Needs: blood (version in .blood-version), node, pnpm, hyperfine.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export PATH="$HOME/.blood/bin:$PATH"

DATA="${HEMO_BENCH_DATA:-$HOME/Downloads/clot-testdata}"
RUNS="${HEMO_BENCH_RUNS:-5}"
COLD_RUNS="${HEMO_BENCH_COLD_RUNS:-3}"

command -v blood >/dev/null 2>&1 || { echo "bench: blood not found on PATH" >&2; exit 2; }
command -v hyperfine >/dev/null 2>&1 || { echo "bench: hyperfine not found (brew install hyperfine)" >&2; exit 2; }

echo "bench: building hemo" >&2
nice -n 19 blood build hemo.main -o out/hemo >&2

if [ ! -x parity/node_modules/.bin/turbo ]; then
  echo "bench: installing pinned turbo in parity/" >&2
  (cd parity && nice -n 19 pnpm install >&2)
fi

exec node bench/bench.mjs --data "$DATA" --runs "$RUNS" --cold-runs "$COLD_RUNS"

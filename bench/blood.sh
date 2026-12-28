#!/bin/sh
# Reproduce the Blood workspace benchmark in bench/BLOOD.md.
#
#   sh bench/blood.sh                 # BloodUI, blood-web, flowscope
#   SYSTO_BLOOD_REPOS=BloodUI sh bench/blood.sh
#
# Reads local copies of public repos from ~/Downloads/systo-testdata/blood
# (override with SYSTO_BLOOD_DATA), works in bench/.work/blood (override with
# SYSTO_BLOOD_WORK) and never modifies the originals. Every build and timed
# run is under `nice -n 19`, one repo at a time. Needs: blood 0.0.25 (default)
# with toolchains 0.0.22/0.0.23 installed for the pinned repos, node, hyperfine.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export PATH="$HOME/.blood/bin:$PATH"

command -v blood >/dev/null 2>&1 || { echo "bench: blood not found on PATH" >&2; exit 2; }
command -v hyperfine >/dev/null 2>&1 || { echo "bench: hyperfine not found (brew install hyperfine)" >&2; exit 2; }

echo "bench: building systo" >&2
nice -n 19 blood build systo.main -o out/systo >&2

if [ "${SYSTO_BLOOD_REPOS:-}" != "BloodUI" ] && [ "${SYSTO_BLOOD_REPOS:-}" != "blood-web" ]; then
  for v in 0.0.22 0.0.23; do
    case "$(blood toolchain list 2>/dev/null)" in
      *"$v"*) ;;
      *) echo "bench: installing Blood toolchain $v" >&2; nice -n 19 blood toolchain install "$v" >&2 ;;
    esac
  done
fi

exec node bench/blood-bench.mjs "$@"
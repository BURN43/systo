#!/bin/sh
# The full local check, the source of truth while GitHub Actions are off.
# Same steps as .github/workflows/ci.yml (parity job) plus the installer tests
# from release.yml. Runs every step, one after another, under `nice -n 19`
# (SYSTO_CHECK_NICE=<n> to change), and exits 1 if any step failed.
#
#   sh scripts/check-local.sh [--base <ref>] [--quick] [--verbose]
#
#   --base <ref>  base for the "expected failures only shrink" check
#                 (default: merge-base of HEAD and origin/integration/v1,
#                 else origin/main; skipped if neither exists)
#   --quick       skip the turbo --repeat 2 baseline run and the harness
#                 self-test (slow, and they don't involve systo)
#   --verbose     stream every step's output instead of only failed ones
#
# Needs blood (version in .blood-version, on PATH or in ~/.blood/bin), node
# with type stripping (>= 22.18), pnpm, npm, git. scripts/check-linux.sh runs
# this inside the systo-linux machine.
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export PATH="$HOME/.blood/bin:$PATH"

base=""
quick=0
verbose=0
while [ $# -gt 0 ]; do
  case "$1" in
    --base) [ $# -ge 2 ] || { echo "--base needs a ref" >&2; exit 2; }; base="$2"; shift 2 ;;
    --quick) quick=1; shift ;;
    --verbose) verbose=1; shift ;;
    -h|--help) sed -n '2,18p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

for c in blood node pnpm npm git; do
  command -v "$c" >/dev/null 2>&1 || { echo "check-local: $c not found on PATH" >&2; exit 2; }
done
want_blood="$(cat .blood-version)"
blood --version 2>/dev/null | grep -q "$want_blood" || {
  echo "check-local: blood $want_blood required, found: $(blood --version 2>&1)" >&2; exit 2; }

if [ -z "$base" ]; then
  for b in origin/integration/v1 origin/main; do
    if git rev-parse --verify --quiet "$b^{commit}" >/dev/null; then
      base="$(git merge-base HEAD "$b")" && break
    fi
  done
fi

NICE="${SYSTO_CHECK_NICE:-19}"
LOGS="$(mktemp -d "${TMPDIR:-/tmp}/systo-check.XXXXXX")"
trap 'rm -rf "$LOGS"' EXIT
n=0
failed=0
notes=""

# step <name> <command...>: runs in $ROOT; prints ok or FAIL plus the log tail.
step() {
  name="$1"; shift
  n=$((n + 1))
  printf '%-48s ' "$name"
  t0=$(date +%s)
  if [ "$verbose" = 1 ]; then
    echo
    (cd "$ROOT" && nice -n "$NICE" "$@") 2>&1 && rc=0 || rc=$?
  else
    (cd "$ROOT" && nice -n "$NICE" "$@") > "$LOGS/$n.log" 2>&1 && rc=0 || rc=$?
  fi
  secs=$(( $(date +%s) - t0 ))
  if [ "$rc" = 0 ]; then
    echo "ok (${secs}s)"
  else
    failed=$((failed + 1))
    echo "FAIL (exit $rc, ${secs}s)"
    [ "$verbose" = 1 ] || tail -n 40 "$LOGS/$n.log" | sed 's/^/    | /'
    notes="$notes
  FAIL $name"
  fi
}

skip() {
  printf '%-48s skipped (%s)\n' "$1" "$2"
  notes="$notes
  skip $1 ($2)"
}

step "blood check" blood check
step "blood test" blood test
step "blood lint" blood lint
step "build systo (out/systo)" blood build systo.main -o out/systo
step "executor: real signals (stop-check.sh)" sh systo/exec/stop-check.sh out/systo
step "executor: dev servers (dev-check.sh)" sh systo/exec/dev-check.sh out/systo
step "watch: real changes (watch-check.sh)" sh systo/watch/watch-check.sh out/systo
step "parity: pnpm install" sh -c 'cd parity && pnpm install --frozen-lockfile'
step "parity: harness unit tests" sh -c 'cd parity && node --test test/*.test.ts'
if [ "$quick" = 1 ]; then
  skip "parity: turbo reproduces baselines (x2)" "--quick"
  skip "parity: harness self-test" "--quick"
else
  step "parity: turbo reproduces baselines (x2)" node parity/run.ts --baseline --repeat 2
  step "parity: harness self-test" node parity/test/selftest.ts
fi
step "parity: systo vs baselines (expected failures)" \
  node parity/run.ts --runner systo --systo-bin out/systo --baseline --expected-failures parity/expected-failures.json
step "parity: systo vs live turbo (expected failures)" \
  node parity/run.ts --compare turbo,systo --systo-bin out/systo --expected-failures parity/expected-failures.json
if [ -n "$base" ]; then
  step "parity: expected failures only shrink" node parity/check-shrink.ts "$base"
else
  skip "parity: expected failures only shrink" "no base ref; pass --base"
fi
step "install.sh tests" sh test/install.test.sh
step "homebrew formula tests" sh packaging/homebrew/test.sh
if [ "$(uname -s)" = Darwin ]; then
  step "macos app bundle tests" sh packaging/macos/test.sh
else
  skip "macos app bundle tests" "not macOS"
fi
step "npm staging tests" node --test npm/test/stage.test.mjs
step "npm e2e (npx systo --version)" sh npm/test/e2e.sh out/systo --version

dirty=""
[ -n "$(git status --porcelain)" ] && dirty=" (uncommitted changes)"
echo
echo "== $(uname -s)/$(uname -m) at $(git rev-parse --short HEAD)$dirty${base:+, shrink base $(git rev-parse --short "$base")}${notes}"
if [ "$failed" -gt 0 ]; then
  echo "== $failed of $n steps failed"
  exit 1
fi
echo "== all $n steps passed"

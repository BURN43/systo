#!/bin/sh
# scripts/check-local.sh on Linux (Ubuntu 24.04 arm64), inside the Kiri
# machine systo-linux. Run on the Mac:
#
#   sh scripts/check-linux.sh [check-local.sh options, e.g. --quick]
#
# What it does:
# - starts the machine if it is stopped, and stops it again at the end
#   (a machine that was already running is left running);
# - clones this repo at the committed HEAD into /home/systo/systo-check inside
#   the machine (uncommitted changes are NOT checked) and runs
#   check-local.sh there, with the shrink check against the same base the
#   Mac would use.
#
# The machine mounts /Users read-write and would default HOME to the Mac
# home. Everything inside runs with HOME=/home/systo and a fixed PATH
# (/home/systo/node for Node 22 + pnpm, /home/systo/.blood for Blood), so
# nothing writes Mac dotfiles or builds in the shared repo directory.
#
# Env: SYSTO_LINUX_MACHINE (default systo-linux), SYSTO_LINUX_USER (default
# systo; an older machine may still use clot), KIRI (default ~/.kiri/bin/kiri).
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MACHINE="${SYSTO_LINUX_MACHINE:-systo-linux}"
LUSER="${SYSTO_LINUX_USER:-systo}"
KIRI="${KIRI:-$HOME/.kiri/bin/kiri}"
[ -x "$KIRI" ] || { echo "check-linux: kiri not found at $KIRI" >&2; exit 2; }

repo="$(git -C "$ROOT" rev-parse --show-toplevel)"
head="$(git -C "$repo" rev-parse HEAD)"
base=""
for b in origin/integration/v1 origin/main; do
  if git -C "$repo" rev-parse --verify --quiet "$b^{commit}" >/dev/null; then
    base="$(git -C "$repo" merge-base HEAD "$b")" && break
  fi
done
if [ -n "$(git -C "$repo" status --porcelain)" ]; then
  echo "check-linux: note: uncommitted changes are not checked (cloning HEAD $(git -C "$repo" rev-parse --short HEAD))" >&2
fi

running() { "$KIRI" machine list 2>/dev/null | awk -v m="$MACHINE" '$1 == m && / Up/ { found = 1 } END { exit !found }'; }

started=0
if ! running; then
  echo "check-linux: starting $MACHINE"
  "$KIRI" machine start "$MACHINE"
  started=1
fi
stop_again() {
  if [ "$started" = 1 ]; then
    echo "check-linux: stopping $MACHINE"
    "$KIRI" machine stop "$MACHINE" || echo "check-linux: could not stop $MACHINE" >&2
  fi
}
trap stop_again EXIT
trap 'exit 130' INT TERM

# Inside the machine: a clean environment, a fresh clone, the local check.
# $1 repo path (same path inside, /Users is mounted), $2 HEAD, $3 base or "".
inner='
set -eu
dest="$HOME/systo-check"
rm -rf "$dest"
git clone -q "$1" "$dest"
cd "$dest"
git -c advice.detachedHead=false checkout -q "$2"
shift 2
if [ -n "$1" ] && git cat-file -e "$1^{commit}" 2>/dev/null; then
  base="$1"; shift; set -- --base "$base" "$@"
else
  shift
fi
exec sh scripts/check-local.sh "$@"
'

set +e
"$KIRI" machine shell "$MACHINE" -- env -i \
  HOME=/home/$LUSER USER=$LUSER LANG=C.UTF-8 TMPDIR=/tmp TERM=dumb \
  PATH=/home/$LUSER/node/bin:/home/$LUSER/.blood/bin:/usr/local/bin:/usr/bin:/bin \
  sh -c "$inner" sh "$repo" "$head" "$base" "$@"
rc=$?
set -e
exit "$rc"

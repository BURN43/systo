#!/bin/sh
# Watch-mode check for systo with a real watcher, real files and real signals.
#
#   blood build systo.main -o out/systo && sh systo/watch/watch-check.sh [path/to/systo]
#
# Builds a throwaway npm workspace (a <- b) whose `build` appends a line to runs.log, then
# checks:
#   1. `systo --watch build` runs a#build then b#build once
#   2. editing a's input reruns a#build and its dependent b#build, with a status line
#   3. editing b's input reruns only b#build (a#build is a cache hit, its script does not run)
#   4. editing an unrelated root file or a git-ignored file reruns nothing
#   5. Ctrl-C while a task is running: exit 130, the task's grandchild is gone, nothing left
# Exits 0 when all pass, 1 otherwise.
set -u

systo=${1:-${SYSTO_BIN:-out/systo}}
case $systo in /*) ;; *) systo=$(pwd)/$systo ;; esac
[ -x "$systo" ] || { echo "no systo binary at $systo" >&2; exit 2; }

tmp=$(mktemp -d "${TMPDIR:-/tmp}/systo-watch.XXXXXX")
tmp=$(cd "$tmp" && pwd -P)
trap 'if [ -n "${wpid:-}" ]; then kill $wpid 2>/dev/null; fi; rm -rf "$tmp"' EXIT
fails=0

ok() { echo "ok   $*"; }
bad() { echo "FAIL $*"; fails=$((fails + 1)); }

# wait_for <file> <pattern> <n> [<seconds>]: until <file> has >= <n> lines matching <pattern>
wait_for() {
    f=$1; pat=$2; want=$3; secs=${4:-10}
    i=0
    while [ "$i" -lt $((secs * 10)) ]; do
        [ -f "$f" ] && [ "$(grep -c -- "$pat" "$f")" -ge "$want" ] && return 0
        sleep 0.1
        i=$((i + 1))
    done
    return 1
}

repo=$tmp/repo
runs=$tmp/runs.log
sleeper=$tmp/sleeper.pid
mkdir -p "$repo/packages/a/src" "$repo/packages/b/src"
cat >"$repo/package.json" <<'EOF'
{ "name": "root", "private": true, "packageManager": "npm@10.0.0", "workspaces": ["packages/*"] }
EOF
cat >"$repo/turbo.json" <<'EOF'
{ "tasks": { "build": { "dependsOn": ["^build"] } } }
EOF
cat >"$repo/packages/a/package.json" <<EOF
{ "name": "a", "version": "1.0.0", "scripts": { "build": "echo ran-a >> '$runs'; if [ -f '$tmp/block' ]; then sleep 300 & echo \$! > '$sleeper'; wait; fi" } }
EOF
echo '// a' >"$repo/packages/a/src/index.js"
cat >"$repo/packages/b/package.json" <<EOF
{ "name": "b", "version": "1.0.0", "dependencies": { "a": "*" }, "scripts": { "build": "echo ran-b >> '$runs'" } }
EOF
echo '// b' >"$repo/packages/b/src/index.js"
echo 'notes' >"$repo/notes.txt"
printf 'packages/a/ignored.log\npackages/a/dist/\n' >"$repo/.gitignore"
(cd "$repo" && git init -q && git add -A && git -c user.email=t@t -c user.name=t commit -qm init) || exit 2

out=$tmp/out.log
(cd "$repo" && exec "$systo" --watch build >"$out" 2>&1) &
wpid=$!

if wait_for "$runs" ran-a 1 && wait_for "$runs" ran-b 1; then
    ok "initial run executes a#build and b#build"
else
    bad "initial run did not execute a#build and b#build"; cat "$out"
fi

echo '// changed' >>"$repo/packages/a/src/index.js"
if wait_for "$runs" ran-a 2 12 && wait_for "$out" "changed: packages/a/src/index.js → re-running a#build, b#build" 1 5 && wait_for "$runs" ran-b 2 5; then
    ok "editing a's input reruns a#build and dependent b#build"
else
    bad "editing a's input did not rerun a#build and b#build"; cat "$out"
fi

echo '// changed' >>"$repo/packages/b/src/index.js"
if wait_for "$out" "changed: packages/b/src/index.js → re-running b#build" 1 12 && wait_for "$runs" ran-b 3 5; then
    sleep 0.5
    if [ "$(wc -l <"$runs" | tr -d ' ')" = 5 ] && [ "$(tail -n 1 "$runs")" = ran-b ]; then
        ok "editing b's input reruns b#build only; a#build is a cache hit"
    else
        bad "editing b's input reran more than b#build: $(tr '\n' ' ' <"$runs")"
    fi
else
    bad "editing b's input did not rerun b#build"; cat "$out"
fi

before=$(wc -l <"$runs" | tr -d ' ')
changes=$(grep -c '^changed: ' "$out")
echo 'more notes' >>"$repo/notes.txt"
echo 'ignored' >>"$repo/packages/a/ignored.log"
mkdir -p "$repo/packages/a/dist"
echo 'out' >"$repo/packages/a/dist/out.txt"
sleep 1.5
if [ "$(wc -l <"$runs" | tr -d ' ')" = "$before" ] && [ "$(grep -c '^changed: ' "$out")" = "$changes" ]; then
    ok "editing an unrelated root file or a git-ignored file reruns nothing"
else
    bad "an unrelated or ignored edit reran tasks"; cat "$out"
fi

touch "$tmp/block"
echo '// slow' >>"$repo/packages/a/src/index.js"
if wait_for "$sleeper" . 1 12; then
    spid=$(cat "$sleeper")
    kill -INT "$wpid"
    wait "$wpid"
    wcode=$?
    wpid=
    sleep 0.5
    if [ "$wcode" = 130 ]; then
        ok "Ctrl-C exits watch mode with 130"
    else
        bad "Ctrl-C exit code was $wcode, expected 130"
    fi
    if kill -0 "$spid" 2>/dev/null; then
        bad "task grandchild $spid survived Ctrl-C"
        kill -9 "$spid" 2>/dev/null
    else
        ok "no task process left after Ctrl-C"
    fi
    left=$(pgrep -f "$tmp" | wc -l | tr -d ' ')
    if [ "$left" = 0 ]; then
        ok "no systo process left after Ctrl-C"
    else
        bad "$left systo process(es) left after Ctrl-C"
    fi
else
    bad "the slow task did not start"
    kill -INT "$wpid" 2>/dev/null; wait "$wpid" 2>/dev/null; wpid=
fi

if [ "$fails" -eq 0 ]; then
    echo "watch-check: ok"
    exit 0
fi
echo "watch-check: $fails failure(s)"
exit 1

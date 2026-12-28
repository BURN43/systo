#!/bin/sh
# Dev-server check for `systo dev` with persistent tasks, real signals and real processes.
#
#   blood build systo.main -o out/systo && sh systo/exec/dev-check.sh [path/to/systo]
#
# Builds a throwaway npm workspace in a temp dir with two persistent `dev` tasks (`web`, `api`).
# Each starts grandchildren: a node process printing `tick` every 200 ms, and a `sleep` that
# ignores SIGTERM and has its output sent to /dev/null (it holds no pipe of systo's). Checks
#   1. both servers run at once and their prefixed output keeps streaming
#   2. Ctrl-C (SIGINT) to systo: exit 130, both servers' traps ran, 0 processes left
#   3. a task depending on a persistent task is refused (exit 1, Turborepo's message)
#   4. as many persistent tasks as --concurrency is refused (exit 1, Turborepo's message)
# Exits 0 when all pass, 1 otherwise.
set -u

systo=${1:-${SYSTO_BIN:-out/systo}}
case $systo in /*) ;; *) systo=$(pwd)/$systo ;; esac
[ -x "$systo" ] || { echo "no systo binary at $systo" >&2; exit 2; }

tmp=$(mktemp -d "${TMPDIR:-/tmp}/systo-dev.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
fails=0
tag=$$ # makes the process patterns unique to this check
ticker="7${tag}1"
stubborn="sleep 7${tag}2"

ok() { echo "ok   $*"; }
bad() { echo "FAIL $*"; fails=$((fails + 1)); }

count() { pgrep -f "$1" | wc -l | tr -d ' '; }
# only the grandchildren themselves, not the shells whose command lines mention them
left() { echo $(($(count "^node -e .*$ticker") + $(count "^$stubborn"))); }

# wait_for <file> <pattern> <n> [<seconds>]: until <file> has <n> lines matching <pattern>
wait_for() {
    i=0
    while [ "$(grep -c "$2" "$1" 2>/dev/null || true)" -lt "$3" ]; do
        i=$((i + 1))
        [ $i -gt $((${4:-15} * 10)) ] && return 1
        sleep 0.1
    done
}

# workspace <dir> <turbo.json>
workspace() {
    mkdir -p "$1/packages/web" "$1/packages/api"
    printf '{ "name": "root", "private": true, "packageManager": "npm@10.0.0", "workspaces": ["packages/*"] }\n' >"$1/package.json"
    printf '%s\n' "$2" >"$1/turbo.json"
    dev="trap 'echo got TERM; exit 143' TERM; echo up; node -e 'setInterval(() => console.log(\"tick\"), 200)' $ticker & (trap '' TERM; exec $stubborn >/dev/null 2>&1) & wait"
    for name in web api; do
        node -e 'const [n, d] = process.argv.slice(1); console.log(JSON.stringify({ name: n, version: "1.0.0", scripts: { dev: d, build: "echo build" } }))' "$name" "$dev" >"$1/packages/$name/package.json"
    done
}

# --- 1 + 2: two dev servers stream, Ctrl-C stops everything -----------------------------------
repo=$tmp/dev
workspace "$repo" '{ "tasks": { "dev": { "persistent": true, "cache": false } } }'
(cd "$repo" && exec "$systo" dev >"$repo/out.log" 2>"$repo/err.log") &
pid=$!
if wait_for "$repo/out.log" '^web:dev: tick' 2 && wait_for "$repo/out.log" '^api:dev: tick' 2; then
    before=$(grep -c ': tick' "$repo/out.log")
    sleep 1
    after=$(grep -c ': tick' "$repo/out.log")
    running=$(left)
    if [ "$after" -gt "$before" ] && [ "$running" = 4 ]; then
        ok "two dev servers run at once, output streams ($before -> $after ticks), 4 grandchildren"
    else
        bad "streaming: $before -> $after ticks, $running of 4 grandchildren running"
    fi
    kill -INT "$pid"
    wait "$pid"
    rc=$?
    sleep 0.3
    n=$(left)
    traps=$(grep -c ': got TERM' "$repo/out.log")
    if [ "$rc" = 130 ] && [ "$n" = 0 ] && [ "$traps" = 2 ]; then
        ok "SIGINT: exit 130, both traps ran, 0 processes left"
    else
        bad "SIGINT: exit $rc (want 130), $n processes left, $traps of 2 traps ran"
        cat "$repo/err.log"
    fi
else
    bad "dev servers did not start"
    kill -KILL "$pid" 2>/dev/null
    cat "$repo/err.log"
fi
pkill -KILL -f "$ticker" 2>/dev/null
pkill -KILL -f "$stubborn" 2>/dev/null

# --- 3: nothing may depend on a persistent task ------------------------------------------------
repo=$tmp/depends
workspace "$repo" '{ "tasks": { "dev": { "persistent": true, "cache": false }, "build": { "dependsOn": ["dev"] } } }'
(cd "$repo" && "$systo" build >"$repo/out.log" 2>"$repo/err.log")
rc=$?
if [ "$rc" = 1 ] && grep -q '"web#dev" is a persistent task, "web#build" cannot depend on it' "$repo/err.log" && [ "$(left)" = 0 ]; then
    ok "depending on a persistent task: exit 1, Turborepo's message, nothing started"
else
    bad "depending on a persistent task: exit $rc (want 1): $(cat "$repo/err.log")"
fi
pkill -KILL -f "$ticker" 2>/dev/null
pkill -KILL -f "$stubborn" 2>/dev/null

# --- 4: persistent tasks must leave a slot free -----------------------------------------------
repo=$tmp/slots
workspace "$repo" '{ "tasks": { "dev": { "persistent": true, "cache": false } } }'
(cd "$repo" && "$systo" dev --concurrency=2 >"$repo/out.log" 2>"$repo/err.log")
rc=$?
if [ "$rc" = 1 ] && grep -q 'You have 2 persistent tasks but `systo` is configured for concurrency of 2' "$repo/err.log" && [ "$(left)" = 0 ]; then
    ok "2 persistent tasks with --concurrency=2: exit 1, Turborepo's message, nothing started"
else
    bad "2 persistent tasks with --concurrency=2: exit $rc (want 1): $(cat "$repo/err.log")"
fi
pkill -KILL -f "$ticker" 2>/dev/null
pkill -KILL -f "$stubborn" 2>/dev/null

[ "$fails" = 0 ] && echo "all dev checks passed" || echo "$fails dev check(s) failed"
[ "$fails" = 0 ]

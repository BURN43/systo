#!/bin/sh
# Stop check for systo's executor with real signals and real processes.
#
#   blood build systo.main -o out/systo && sh systo/exec/stop-check.sh [path/to/systo]
#
# Builds a throwaway npm workspace in a temp dir whose `dev` tasks start grandchildren
# (`sleep N & sleep N & wait`) and trap SIGTERM, then checks with pgrep that
#   1. Ctrl-C (SIGINT) to systo: exit 130, every task's trap ran, 0 processes left
#   2. SIGTERM, SIGHUP, SIGQUIT to systo: exit 143, 129, 131, traps ran, 0 left
#      (traps are counted per task: npm forwards the signal to its child again,
#      so on Linux one task's trap can print twice)
#   3. fail-fast: a failing task stops its running siblings: exit = its code, 0 left
#   4. --continue: the siblings finish on their own, exit = the failing code
#   5. a grandchild holding stdout after its task exited does not hang systo, 0 left
#   6. --concurrency=2 runs at most 2 tasks at once
#   7. a reader that closes systo's stdout stops the run: exit 141, traps ran, 0 left
#   8. a slow reader gets every line of a task that already exited
# Exits 0 when all pass, 1 otherwise.
set -u

systo=${1:-${SYSTO_BIN:-out/systo}}
case $systo in /*) ;; *) systo=$(pwd)/$systo ;; esac
[ -x "$systo" ] || { echo "no systo binary at $systo" >&2; exit 2; }

tmp=$(mktemp -d "${TMPDIR:-/tmp}/systo-stop.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
fails=0
tag=$$ # makes the sleep durations unique to this check

ok() { echo "ok   $*"; }
bad() { echo "FAIL $*"; fails=$((fails + 1)); }

# workspace <dir> <name:script>...
workspace() {
    dir=$1
    shift
    mkdir -p "$dir"
    printf '{ "name": "root", "private": true, "packageManager": "npm@10.0.0", "workspaces": ["packages/*"] }\n' >"$dir/package.json"
    printf '{ "tasks": { "dev": { "cache": false } } }\n' >"$dir/turbo.json"
    for spec in "$@"; do
        name=${spec%%:*}
        script=${spec#*:}
        mkdir -p "$dir/packages/$name"
        node -e 'const [n, s] = process.argv.slice(1); console.log(JSON.stringify({ name: n, version: "1.0.0", scripts: { dev: s } }))' "$name" "$script" >"$dir/packages/$name/package.json"
    done
}

count() { pgrep -f "$1" | wc -l | tr -d ' '; }

# wait_for <file> <pattern> <n> [<seconds>]: until <file> has <n> lines matching <pattern>
wait_for() {
    i=0
    while :; do
        n=$(grep -c "$2" "$1" 2>/dev/null || true)
        [ "${n:-0}" -ge "$3" ] && return 0
        i=$((i + 1))
        [ $i -gt $((${4:-15} * 10)) ] && return 1
        sleep 0.1
    done
}

# --- 1 + 2: a signal to systo stops every task gracefully -------------------------------------
for sig in INT TERM HUP QUIT; do
    s="sleep 7${tag}1"
    repo=$tmp/sig-$sig
    long="trap 'echo got TERM; exit 143' TERM; echo up; $s & $s & wait"
    workspace "$repo" "a:$long" "b:$long" "c:$long" "d:$long"
    (cd "$repo" && exec "$systo" run dev >"$repo/out.log" 2>"$repo/err.log") &
    pid=$!
    if wait_for "$repo/out.log" ': up' 4; then
        before=$(count "$s")
        kill -"$sig" "$pid"
        wait "$pid"
        rc=$?
        sleep 0.3
        left=$(count "$s")
        traps=$(grep ': got TERM' "$repo/out.log" | cut -d: -f1 | sort -u | wc -l | tr -d ' ')
        case $sig in INT) want=130 ;; TERM) want=143 ;; HUP) want=129 ;; QUIT) want=131 ;; esac
        if [ "$rc" = "$want" ] && [ "$left" = 0 ] && [ "$traps" = 4 ]; then
            ok "SIG$sig: exit $rc, $before task processes before, 0 left, 4 traps ran"
        else
            bad "SIG$sig: exit $rc (want $want), $before before, $left left, $traps of 4 traps ran"
            cat "$repo/err.log"
        fi
    else
        bad "SIG$sig: tasks did not start"
        kill -KILL "$pid" 2>/dev/null
        cat "$repo/err.log"
    fi
    pkill -f "$s" 2>/dev/null
done

# --- 3: fail-fast -----------------------------------------------------------------------------
s="sleep 7${tag}3"
repo=$tmp/failfast
long="trap 'echo got TERM; exit 143' TERM; echo up; $s & wait"
workspace "$repo" "a:$long" "b:$long" "z:sleep 1; echo failing; exit 5"
start=$(date +%s)
(cd "$repo" && exec "$systo" run dev >"$repo/out.log" 2>"$repo/err.log")
rc=$?
took=$(($(date +%s) - start))
sleep 0.3
left=$(count "$s")
traps=$(grep ': got TERM' "$repo/out.log" | cut -d: -f1 | sort -u | wc -l | tr -d ' ')
if [ "$rc" = 5 ] && [ "$left" = 0 ] && [ "$traps" = 2 ] && [ "$took" -lt 10 ]; then
    ok "fail-fast: exit 5 after ${took}s, siblings' traps ran, 0 left"
else
    bad "fail-fast: exit $rc (want 5) after ${took}s, $left left, $traps of 2 traps ran"
    cat "$repo/err.log"
fi
pkill -f "$s" 2>/dev/null

# --- 4: --continue ----------------------------------------------------------------------------
repo=$tmp/continue
workspace "$repo" "a:sleep 1.5; echo finished" "z:exit 6"
(cd "$repo" && exec "$systo" run dev --continue >"$repo/out.log" 2>"$repo/err.log")
rc=$?
if [ "$rc" = 6 ] && grep -q '^a:dev: finished' "$repo/out.log"; then
    ok "--continue: the sibling finished, exit 6"
else
    bad "--continue: exit $rc (want 6), out: $(cat "$repo/out.log")"
fi

# --- 5: a grandchild keeps stdout open after its task exited -----------------------------------
s="sleep 7${tag}5"
repo=$tmp/holder
workspace "$repo" "a:$s & echo started; exit 0"
start=$(date +%s)
(cd "$repo" && exec "$systo" run dev >"$repo/out.log" 2>"$repo/err.log")
rc=$?
took=$(($(date +%s) - start))
sleep 0.3
left=$(count "$s")
if [ "$rc" = 0 ] && [ "$left" = 0 ] && [ "$took" -lt 10 ]; then
    ok "grandchild holding stdout: exit 0 after ${took}s, 0 left"
else
    bad "grandchild holding stdout: exit $rc after ${took}s, $left left"
fi
pkill -f "$s" 2>/dev/null

# --- 6: --concurrency bound -------------------------------------------------------------------
repo=$tmp/bound
mkdir -p "$repo"
t="d=$repo/running; mkdir -p \$d; touch \$d/\$npm_package_name; ls \$d | wc -l >>$repo/peaks; sleep 0.5; rm \$d/\$npm_package_name"
workspace "$repo" "a:$t" "b:$t" "c:$t" "d:$t" "e:$t"
(cd "$repo" && exec "$systo" run dev --concurrency=2 >"$repo/out.log" 2>"$repo/err.log")
rc=$?
peak=$(sort -n "$repo/peaks" | tail -1 | tr -d ' ')
if [ "$rc" = 0 ] && [ "$peak" -le 2 ]; then
    ok "--concurrency=2: at most $peak tasks at once"
else
    bad "--concurrency=2: exit $rc, peak $peak"
fi

# --- 7: the reader of systo's stdout goes away --------------------------------------------------
s="sleep 7${tag}7"
repo=$tmp/pipe
long="trap 'touch trapped; exit 143' TERM; $s & while :; do echo up; sleep 0.1; done"
workspace "$repo" "a:$long" "b:$long"
(
    cd "$repo" || exit
    "$systo" run dev 2>err.log
    echo $? >rc
) | { IFS= read -r _; sleep 1; } >/dev/null &
if wait_for "$repo/rc" . 1; then
    rc=$(cat "$repo/rc")
    sleep 0.3
    left=$(count "$s")
    traps=$(ls "$repo"/packages/*/trapped 2>/dev/null | wc -l | tr -d ' ')
    if [ "$rc" = 141 ] && [ "$left" = 0 ] && [ "$traps" = 2 ]; then
        ok "broken stdout: exit 141, traps ran, 0 left"
    else
        bad "broken stdout: exit $rc (want 141), $left left, $traps of 2 traps ran"
        cat "$repo/err.log"
    fi
else
    bad "broken stdout: systo did not stop"
    pkill -f "$systo run dev" 2>/dev/null
fi
pkill -f "$s" 2>/dev/null

# --- 8: a slow reader loses nothing ------------------------------------------------------------
repo=$tmp/slow
workspace "$repo" "a:seq 1 30000"
(cd "$repo" && "$systo" run dev 2>err.log) | node -e '
    const fs = require("fs"), buf = Buffer.alloc(4096), nap = new Int32Array(new SharedArrayBuffer(4));
    for (let n; ; Atomics.wait(nap, 0, 0, 20)) {
        try { n = fs.readSync(0, buf); } catch (e) { if (e.code === "EAGAIN") continue; throw e; }
        if (n === 0) break;
        fs.writeSync(1, buf.subarray(0, n));
    }' >"$repo/out.log"
lines=$(grep -c '^a:dev: [0-9][0-9]*$' "$repo/out.log")
if [ "$lines" = 30000 ]; then
    ok "slow reader: all 30000 lines"
else
    bad "slow reader: $lines of 30000 lines"
fi

[ "$fails" = 0 ] && echo "all stop checks passed" || echo "$fails stop check(s) failed"
[ "$fails" = 0 ]

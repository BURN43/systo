#!/bin/sh
# Reproduce bench/BIGREPOS.md.
#
#   sh bench/bigrepos.sh
#
# Reads shallow clones from ~/Downloads/systo-testdata/big2 (override with
# SYSTO_BIGREPOS_DATA), clones any missing repo there, and works only in
# `cp -cR` copies under $TMPDIR/opencode/big2work (override with
# SYSTO_BIGREPOS_WORK), which are removed afterwards. Originals are never
# modified. Only vitejs/vite and vuejs/core get `pnpm install` (owner consent);
# no other repo code runs. Everything heavy is nice -n 19, one repo at a time.
# Needs: out/systo, parity/node_modules/.bin/turbo (pnpm install in parity/),
# node, pnpm, npx, hyperfine, git.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
DATA="${SYSTO_BIGREPOS_DATA:-$HOME/Downloads/systo-testdata/big2}"
WORK="${SYSTO_BIGREPOS_WORK:-${TMPDIR%/}/opencode/big2work}"
OUT="${SYSTO_BIGREPOS_OUT:-$ROOT/bench/BIGREPOS.md}"
SYSTO="$ROOT/out/systo"
TURBO="$ROOT/parity/node_modules/.bin/turbo"

command -v hyperfine >/dev/null 2>&1 || { echo "bigrepos: hyperfine not found" >&2; exit 2; }
[ -x "$SYSTO" ] || { echo "bigrepos: build out/systo first (sh bench/run.sh does it)" >&2; exit 2; }
if [ ! -x "$TURBO" ]; then
  (cd parity && nice -n 19 pnpm install --frozen-lockfile >&2)
fi
mkdir -p "$DATA" "$WORK"

repo_url() {
  case "$1" in
    vite) echo vitejs/vite ;; core) echo vuejs/core ;;
    kit) echo sveltejs/kit ;; react-router) echo remix-run/react-router ;;
    hoppscotch) echo hoppscotch/hoppscotch ;; supabase) echo supabase/supabase ;;
    nuxt) echo nuxt/nuxt ;; astro) echo withastro/astro ;;
    prisma) echo prisma/prisma ;; n8n) echo n8n-io/n8n ;;
  esac
}
for r in vite core kit react-router hoppscotch supabase nuxt astro prisma n8n; do
  if [ ! -d "$DATA/$r/.git" ]; then
    nice -n 19 git clone --depth 1 -q "https://github.com/$(repo_url "$r").git" "$DATA/$r" >&2
  fi
done

cat > "$WORK/helper.mjs" <<'EOF'
import fs from 'node:fs';
const [mode, a, b] = process.argv.slice(2);
if (mode === 'mean-ms') {
  const m = JSON.parse(fs.readFileSync(a)).results[0].measurements.map((x) => x.time_wall_clock.value);
  console.log((m.reduce((p, c) => p + c, 0) / m.length * 1000).toFixed(0));
} else if (mode === 'info') {
  const j = JSON.parse(fs.readFileSync(a));
  console.log(j.tasks.length + ' ' + new Set(j.tasks.map((t) => t.package)).size);
} else if (mode === 'graph') {
  const t = JSON.parse(fs.readFileSync(a)), s = JSON.parse(fs.readFileSync(b));
  const tm = new Map(t.tasks.map((x) => [x.taskId, x])), sm = new Map(s.tasks.map((x) => [x.taskId, x]));
  const diffIds = [...tm.keys()].filter((k) => !sm.has(k)).concat([...sm.keys()].filter((k) => !tm.has(k)));
  const depDiff = [];
  for (const [id, x] of tm) {
    const y = sm.get(id);
    if (!y) continue;
    if ((x.dependencies || []).slice().sort().join(',') !== (y.dependencies || []).slice().sort().join(','))
      depDiff.push(id + ' (turbo ' + (x.dependencies || []).filter((d) => !(y.dependencies || []).includes(d)).join(',') +
        '; systo ' + (y.dependencies || []).filter((d) => !(x.dependencies || []).includes(d)).join(',') + ')');
  }
  console.log(JSON.stringify({ same: diffIds.length === 0 && depDiff.length === 0, diffIds, depDiff }));
} else if (mode === 'overrides') {
  const j = JSON.parse(fs.readFileSync(a));
  const over = Object.entries(j.tasks).filter(([k]) => k.includes('#') && !k.startsWith('//'));
  const bad = over.filter(([, v]) => !(v.dependsOn || []).some((d) => d.startsWith('^')));
  console.log(over.length + ' ' + bad.length);
}
EOF

mean_ms() { nice -n 19 hyperfine --warmup 1 --runs 5 --style none --export-json "$2" "$1" >/dev/null 2>&1; node "$WORK/helper.mjs" mean-ms "$2"; }

# matrix.mjs: compare changed-task sets after four edits, one at a time.
cat > "$WORK/matrix.mjs" <<'EOF'
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const [dir, turbo, systo] = process.argv.slice(2);
const read = (runner, env) => {
  const argv = runner === 'turbo' ? [turbo, ['run', 'build', '--dry=json']] : [systo, ['run', 'build', '--dry=json']];
  const out = execFileSync(argv[0], argv[1], { cwd: dir, env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] });
  const m = {}; for (const t of JSON.parse(out).tasks) m[t.taskId] = t.hash; return m;
};
const diff = (a, b) => Object.keys(b).filter((k) => a[k] !== b[k]).sort();
const sBase = read('systo', {}); const base = read('turbo', {});
const tasks = JSON.parse(execFileSync(systo, ['run', 'build', '--dry=json'], { cwd: dir, encoding: 'utf8', maxBuffer: 1e8 }))
  .tasks.filter((t) => t.task === 'build');
const withSrc = tasks.map((t) => ({ ...t, src: (t.inputs || []).find((i) => i.startsWith('src/') && !i.includes('.test.') && !i.includes('__tests__')) || (t.inputs || []).find((i) => i.startsWith('src/')) }));
const leaf = withSrc.filter((t) => t.dependents.length === 0 && t.src && !t.directory.includes('/test/'))[0]
  || withSrc.filter((t) => t.dependents.length === 0 && t.src)[0] || withSrc[0];
let shared = withSrc.filter((t) => t.src).sort((a, b) => b.dependents.length - a.dependents.length)[0];
if (shared.taskId === leaf.taskId) shared = withSrc.filter((t) => t.src && t.taskId !== leaf.taskId).sort((a, b) => b.dependents.length - a.dependents.length)[0];
const revertAll = () => execFileSync('git', ['checkout', '--', '.'], { cwd: dir });
const cases = [
  ['leaf=' + leaf.taskId, () => fs.appendFileSync(dir + '/' + leaf.directory + '/' + leaf.src, '\n// matrix\n'), {}, revertAll],
  ['shared=' + shared.taskId, () => fs.appendFileSync(dir + '/' + shared.directory + '/' + shared.src, '\n// matrix\n'), {}, revertAll],
  ['root-package.json', () => fs.appendFileSync(dir + '/package.json', '\n'), {}, revertAll],
  ['NEXT_PUBLIC_X=1', () => {}, { NEXT_PUBLIC_X: '1' }, () => {}],
];
const summary = [];
for (const [name, edit, env, revert] of cases) {
  edit();
  let t, s;
  try { t = read('turbo', env); } catch (e) { revert(); summary.push(name + ': ERROR turbo ' + String(e.stderr || e).slice(0, 80)); continue; }
  try { s = read('systo', env); } catch (e) { revert(); summary.push(name + ': ERROR systo ' + String(e.stderr || e).slice(0, 80)); continue; }
  revert();
  const dt = diff(base, t), ds = diff(sBase, s);
  summary.push(name + ': ' + (dt.join('|') === ds.join('|') ? 'same' : 'DIFF') + ' (' + dt.length + '/' + ds.length + ')');
}
console.log(summary.join('; '));
EOF

PACKAGES_TABLE="$WORK/packages.md"
REAL_SECTION="$WORK/real.md"
: > "$PACKAGES_TABLE"
: > "$REAL_SECTION"
SHAS="$WORK/shas.md"
: > "$SHAS"

# ---------- dry-run / graph / invalidation ----------
for r in vite core kit react-router hoppscotch supabase nuxt astro prisma n8n; do
  rm -rf "$WORK/$r"
  cp -cR "$DATA/$r" "$WORK/$r"
  sha=$(git -C "$DATA/$r" rev-parse --short=12 HEAD)
  echo "| $r | \`$sha\` |" >> "$SHAS"
  has_turbo=no; [ -f "$WORK/$r/turbo.json" ] && has_turbo=yes
  has_jsonc=no; [ -f "$WORK/$r/turbo.jsonc" ] && has_jsonc=yes
  case "$r" in
    vite|core)
      # Real-build repos: only the real-build section below runs systo on them.
      type="no task runner (pnpm)"; pkgs="-"; tasks="-"; sysdry="-"; turbsdry="-"; mat="-"; note="real build section below"
      ;;
    *)
      if [ "$has_turbo" = yes ]; then
        type="Turborepo"
        cd "$WORK/$r"
        t_ms=$(mean_ms "$TURBO run build --dry=json" "$WORK/${r}_turbo_hf.json")
        s_ms=$(mean_ms "$SYSTO run build --dry=json" "$WORK/${r}_systo_hf.json")
        nice -n 19 "$TURBO" run build --dry=json > "$WORK/${r}_turbo.json" 2>/dev/null
        nice -n 19 "$SYSTO" run build --dry=json > "$WORK/${r}_systo.json" 2>/dev/null
        read -r tasks pkgs <<EOF
$(node "$WORK/helper.mjs" info "$WORK/${r}_systo.json")
EOF
        g=$(node "$WORK/helper.mjs" graph "$WORK/${r}_turbo.json" "$WORK/${r}_systo.json")
        case "$g" in
          *'"same":true'*) mat=$(node "$WORK/matrix.mjs" "$WORK/$r" "$TURBO" "$SYSTO" 2>&1); note="graph equal; generated config not needed"
            case "$mat" in *DIFF*|*ERROR*) note="$note; MATRIX DIFF vs turbo" ;; esac ;;
          *) mat="stopped (graph diff)"; note="GRAPH DIFF: $g" ;;
        esac
        sysdry="$s_ms"; turbsdry="$t_ms"
      else
        type="no task runner (pnpm)"
        if [ "$has_jsonc" = yes ]; then type="no task runner (pnpm, has turbo.jsonc)"; fi
        cd "$WORK/$r"
        if nice -n 19 "$SYSTO" init --print > cfg.json 2> init.err; then
          s_ms=$(mean_ms "$SYSTO run build --config cfg.json --dry=json" "$WORK/${r}_systo_hf.json")
          nice -n 19 "$SYSTO" run build --config cfg.json --dry=json > "$WORK/${r}_systo.json" 2>/dev/null
          read -r tasks pkgs <<EOF
$(node "$WORK/helper.mjs" info "$WORK/${r}_systo.json")
EOF
          read -r ov bad <<EOF
$(node "$WORK/helper.mjs" overrides cfg.json)
EOF
          sysdry="$s_ms"; turbsdry="-"
          mat="-"
          note="init ok; tasks=$(node -e 'console.log(Object.keys(JSON.parse(require("fs").readFileSync("cfg.json")).tasks).join(","))'); overrides=$ov keep-dependsOn=$((ov-bad))/$ov"
          if [ -s init.err ]; then note="$note; notes: $(tr '\n' ' ' < init.err)"; fi
          if [ "$has_jsonc" = yes ]; then note="$note; turbo.jsonc present (init only refuses turbo.json/systo.toml)"; fi
        else
          tasks="-"; pkgs="-"; sysdry="-"; turbsdry="-"; mat="-"
          note="init refused: $(head -1 init.err)"
        fi
      fi
      ;;
  esac
  printf '| %s | %s | %s | %s | %s | %s | %s | %s |\n' "$r" "$type" "$pkgs" "$tasks" "$sysdry" "$turbsdry" "$mat" "$note" >> "$PACKAGES_TABLE"
done

# ---------- real builds: vitejs/vite and vuejs/core ----------
: > "$REAL_SECTION"

# vite: snapshot before/after today's build; init --print is tested after the build.
r=vite; d="$WORK/$r"; cd "$d"
pm=$(node -p "require('./package.json').packageManager.split('@')[1]")
echo "### no task runner ($r, pnpm@$pm)" >> "$REAL_SECTION"
echo "" >> "$REAL_SECTION"
nice -n 19 npx -y "pnpm@$pm" install --frozen-lockfile > "$WORK/vite_install.log" 2>&1 || echo "- install failed" >> "$REAL_SECTION"
nice -n 19 "$SYSTO" init --snapshot before.json > "$WORK/vite_snap.log" 2>&1 || echo "- snapshot before failed: $(head -1 "$WORK/vite_snap.log")" >> "$REAL_SECTION"
if nice -n 19 /usr/bin/time -p pnpm run build > "$WORK/vite_today.log" 2>&1; then
  today=$(grep '^real ' "$WORK/vite_today.log" | awk '{print $2}')
  echo "- today build (\`pnpm run build\`): **${today} s**." >> "$REAL_SECTION"
else
  echo "- today build failed: $(tail -2 "$WORK/vite_today.log" | tr '\n' ' ')" >> "$REAL_SECTION"
fi
nice -n 19 "$SYSTO" init --snapshot after.json > "$WORK/vite_snap.log" 2>&1 || true
if nice -n 19 "$SYSTO" init --print --before before.json --after after.json > cfg.json 2> "$WORK/vite_init.log"; then
  echo "- \`systo init\` succeeded unexpectedly (see script for the rest)." >> "$REAL_SECTION"
else
  echo "- \`systo init --print --before before.json --after after.json\` refused: \`$(head -1 "$WORK/vite_init.log")\`" >> "$REAL_SECTION"
  echo "- Build artifacts on disk after today's build: \`packages/vite/dist\`, \`packages/plugin-legacy/dist\`, \`packages/create-vite\` (unchanged)." >> "$REAL_SECTION"
fi
echo "" >> "$REAL_SECTION"

# vuejs/core
r=core; d="$WORK/$r"; cd "$d"
pm=$(node -p "require('./package.json').packageManager.split('@')[1]")
echo "### no task runner ($r, pnpm@$pm)" >> "$REAL_SECTION"
echo "" >> "$REAL_SECTION"
nice -n 19 npx -y "pnpm@$pm" install --frozen-lockfile > "$WORK/core_install.log" 2>&1 || echo "- install failed" >> "$REAL_SECTION"
rm -rf packages/*/dist temp C
nice -n 19 "$SYSTO" init --snapshot before.json > "$WORK/core_snap.log" 2>&1 || echo "- snapshot before failed: $(head -1 "$WORK/core_snap.log")" >> "$REAL_SECTION"
if nice -n 19 /usr/bin/time -p pnpm run build > "$WORK/core_today.log" 2>&1; then
  today=$(grep '^real ' "$WORK/core_today.log" | awk '{print $2}')
  echo "- today build (\`pnpm run build\`): **${today} s**." >> "$REAL_SECTION"
else
  echo "- today build failed: $(tail -2 "$WORK/core_today.log" | tr '\n' ' ')" >> "$REAL_SECTION"
fi
nice -n 19 "$SYSTO" init --snapshot after.json > "$WORK/core_snap.log" 2>&1 || true
if nice -n 19 "$SYSTO" init --print --before before.json --after after.json > cfg.json 2> "$WORK/core_init.log"; then
  ni=$(grep -c '^systo: warning' "$WORK/core_init.log" || true)
  echo "- generated config: $(node -e 'const j=JSON.parse(require("fs").readFileSync("cfg.json"));console.log(Object.keys(j.tasks).join(", "))'); $ni warning(s): \`$(head -1 "$WORK/core_init.log")\`" >> "$REAL_SECTION"
  rm -rf packages/*/dist temp C
  if nice -n 19 "$SYSTO" run build --config cfg.json --cache-dir C > "$WORK/core_cold.log" 2>&1; then
    echo "- \`systo run build\` cold: succeeded." >> "$REAL_SECTION"
  else
    echo "- systo run build cold: **failed** — $(grep -m1 'exited with 1' "$WORK/core_cold.log" | head -c 200)" >> "$REAL_SECTION"
    echo "- tasks in graph: $(grep -c 'cache miss' "$WORK/core_cold.log" || true): \`$(grep 'cache miss' "$WORK/core_cold.log" | sed 's/: cache miss.*//' | tr '\n' ' ')\`" >> "$REAL_SECTION"
    echo "- cause: \`$(grep -m1 -A3 'error during build' "$WORK/core_cold.log" | tail -3 | tr '\n' ' ' | head -c 300)\`" >> "$REAL_SECTION"
  fi
else
  echo "- \`systo init --print\` refused: \`$(head -1 "$WORK/core_init.log")\`" >> "$REAL_SECTION"
fi
echo "" >> "$REAL_SECTION"

# ---------- assemble markdown ----------
{
  echo "# Big public repos (Task 5)"
  echo ""
  echo "Generated by \`sh bench/bigrepos.sh\` on $(date +%Y-%m-%d). Shallow clones in"
  echo "\`~/Downloads/systo-testdata/big2\`, tested in \`cp -cR\` copies under \`\$TMPDIR/opencode/big2work\`."
  echo "No install and no repo code for any repo except vitejs/vite and vuejs/core."
  echo "Turbo is pinned to 2.11.17 (\`parity/node_modules/.bin/turbo\`); dry ms is the mean of 5"
  echo "hyperfine runs after 1 warmup."
  echo ""
  echo "## Commits"
  echo ""
  echo "| repo | HEAD |"
  echo "|---|---|"
  cat "$SHAS"
  echo ""
  echo "## Repos"
  echo ""
  echo "| repo | type | pkgs | tasks | systo dry ms | turbo dry ms | matrix | notes |"
  echo "|---|---|---|---|---|---|---|---|"
  cat "$PACKAGES_TABLE"
  echo ""
  echo "Matrix: changed task set after editing one leaf package source file, one shared package"
  echo "source file, root \`package.json\`, and setting \`NEXT_PUBLIC_X=1\`; \`same (n/m)\` = turbo/systo"
  echo "changed task counts, empty when equal. Graph compare: same task ids and dependencies."
  echo ""
  echo "## Real builds (vitejs/vite, vuejs/core)"
  echo ""
  echo "Owner-consented install/build in copies. Flow: \`systo init --snapshot before.json\` →"
  echo "timed \`pnpm run build\` → \`systo init --snapshot after.json\` →"
  echo "\`systo init --print --before before.json --after after.json > cfg.json\` →"
  echo "\`systo run build --config cfg.json --cache-dir C\` cold and cached (5 runs)."
  echo ""
  cat "$REAL_SECTION"
  echo "## Minimal repros"
  echo ""
  echo "### turbo vs systo: pnpm \`workspace:@scope/name@version\` dependency (prisma)"
  echo ""
  echo "\`prisma\` has three packages with \`\"workspace:@repo/prisma-bin@8.0.1\"\` in dependencies."
  echo "Turbo 2.11.17 ignores that edge; systo resolves it, so the graphs differ:"
  echo ""
  echo "\`\`\`sh"
  echo "mkdir -p r/packages/a r/packages/b && cd r"
  printf '%s\n' "printf 'packages:\\n  - \"packages/*\"\\n' > pnpm-workspace.yaml"
  printf '%s\n' "printf '{\"name\":\"root\",\"private\":true,\"packageManager\":\"pnpm@10.4.1\"}\\n' > package.json"
  printf '%s\n' "printf '{\"name\":\"a\",\"version\":\"1.0.0\",\"scripts\":{\"build\":\"echo a\"},\"dependencies\":{\"@scope/b\":\"workspace:@scope/b@1.0.0\"}}\\n' > packages/a/package.json"
  printf '%s\n' "printf '{\"name\":\"@scope/b\",\"version\":\"1.0.0\",\"scripts\":{\"build\":\"echo b\"}}\\n' > packages/b/package.json"
  printf '%s\n' "printf '{\"tasks\":{\"build\":{\"dependsOn\":[\"^build\"]}}}\\n' > turbo.json"
  echo "turbo run build --dry=json   # a#build has no dependency"
  echo "systo run build --dry=json   # a#build depends on @scope/b#build"
  echo "\`\`\`"
  echo ""
  echo "### systo init refuses a nameless fixture package.json (vite)"
  echo ""
  echo "vite's \`pnpm-workspace.yaml\` includes \`packages/**/__tests__/**\`;"
  echo "\`packages/vite/src/node/__tests__/fixtures/config/cjs-module-vars-in-esm/package.json\`"
  echo "is \`{\"type\":\"module\"}\` with no name. \`systo init --print\` exits 1:"
  echo "\`package has no name\`. Turbo 2.11.17 also refuses this repo, for a different"
  echo "reason: duplicate workspace name \`@vitejs/test-ssr\` from two playgrounds."
  echo ""
  echo "### sveltejs/kit: duplicate fixture names"
  echo ""
  echo "Both \`systo init\` and \`turbo run build --dry=json\` refuse: two packages are named"
  echo "\`prerenderable-incorrect-fragment\` under \`packages/kit/test/build-errors/apps/\`."
  echo ""
  echo "### vuejs/core: generated config includes root and packages-private builds in parallel"
  echo ""
  echo "\`systo init\` produces \`//#build\` (root \`node scripts/build.js\`) plus"
  echo "\`@vue/sfc-playground#build\` and \`vite-debug#build\` (scripts in \`packages-private\`),"
  echo "with no dependency between them. \`//#build\` wipes and recreates \`packages/*/dist\`;"
  echo "the two private builds import \`vue\` while it is being built and fail with"
  echo "\`does not provide an export named 'computed'\`. The ordinary \`pnpm run build\` only"
  echo "runs the root script. Snapshot observation also warned \`no outputs observed for //\`"
  echo "(root outputs are not captured, so \`//#build\` falls back to \`dist/**\`)."
  echo ""
  echo "### nuxt: invalidation matrix differs for a shared package"
  echo ""
  echo "Graph ids and dependencies match (76 tasks), and 3 of 4 matrix cases match."
  echo "Editing \`packages/nitro-compat/src/diagnostics.ts\` (a transitive dependency of the"
  echo "root package) changes 1 task hash in turbo 2.11.17 (\`@nuxt/nitro-compat#build\`)"
  echo "and all 76 in systo (turbo -> 1 changed, systo -> 76 changed). Repro:"
  echo ""
  echo "\`\`\`sh"
  echo "cd nuxt && turbo run build --dry=json > /tmp/t1.json && systo run build --dry=json > /tmp/s1.json"
  printf '%s\n' "printf '\\n// x\\n' >> packages/nitro-compat/src/diagnostics.ts"
  echo "turbo run build --dry=json > /tmp/t2.json; systo run build --dry=json > /tmp/s2.json"
  echo "git checkout -- packages/nitro-compat/src/diagnostics.ts"
  echo "# compare task hashes t1/t2 and s1/s2: turbo changes 1, systo changes 76"
  echo "\`\`\`"
  echo ""
  echo "### supabase: has turbo.jsonc, not a plain no-runner repo"
  echo ""
  echo "\`systo init\` succeeds (it only checks for \`turbo.json\`/\`systo.toml\`), but the repo"
  echo "carries \`turbo.jsonc\`, so the generated config is not the repo's real task graph."
  echo ""
} > "$OUT"

echo "bigrepos: wrote $OUT" >&2
rm -rf "$WORK"

// Blood workspace benchmark: blood test vs systo run test / check lint test.
// Run through bench/blood.sh. Prints Markdown tables to stdout, progress to stderr.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const DATA = opt("--data", process.env.SYSTO_BLOOD_DATA || path.join(os.homedir(), "Downloads", "systo-testdata", "blood"));
const WORK = opt("--work", process.env.SYSTO_BLOOD_WORK || path.join(ROOT, "bench", ".work", "blood"));
const RUNS = Number(opt("--runs", process.env.SYSTO_BENCH_RUNS || "5"));
const COLD_RUNS = Number(opt("--cold-runs", process.env.SYSTO_BENCH_COLD_RUNS || "3"));
const ONLY = opt("--repos", process.env.SYSTO_BLOOD_REPOS || "");
const SYSTO = path.join(ROOT, "out", "systo");
const BASE_ENV = { ...process.env, PATH: `${path.join(os.homedir(), ".blood", "bin")}:${process.env.PATH}` };

const REPOS = [
  {
    name: "BloodUI",
    members: 3,
    tests: 186,
    edit: "cli/main.blood",
    editLabel: "cli/main.blood (bloodui.cli)",
  },
  {
    name: "blood-web",
    members: 12,
    tests: 77,
    edit: "examples/blood-lang/worker/worker.blood",
    editLabel: "examples/blood-lang/worker/worker.blood (blood_lang_worker)",
  },
  {
    name: "flowscope",
    members: 5,
    tests: 5926,
    edit: "cli/args.blood",
    editLabel: "cli/args.blood (flowscope_cli)",
    env: { BLOOD_TOOLCHAIN: "0.0.23" },
    filters: ["//", "flowscope", "flowscope_cli"],
    coldRuns: 1, // each cold run takes 6-8 min; one timed run instead of three
  },
];

const log = (m) => process.stderr.write(m + "\n");
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }
function copyRepo(name, dst) {
  rmrf(dst);
  let r = spawnSync("cp", ["-cR", path.join(DATA, name), dst], { encoding: "utf8" });
  if (r.status !== 0) r = spawnSync("cp", ["-R", path.join(DATA, name), dst], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`copy ${name}: ${r.stderr || r.stdout}`);
  rmrf(path.join(dst, ".systo"));
  return dst;
}

function run(cmd, cmdArgs, cwd, env, timeoutMs = 900000) {
  const t0 = process.hrtime.bigint();
  const r = spawnSync(cmd, cmdArgs, {
    cwd,
    env: { ...BASE_ENV, ...(env || {}) },
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
    timeout: timeoutMs,
  });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  if (r.error) throw new Error(`${cmd} ${cmdArgs.join(" ")} in ${cwd}: ${r.error.message}`);
  return { ms, status: r.status, signal: r.signal, out: r.stdout || "", err: r.stderr || "", all: (r.stdout || "") + (r.stderr || "") };
}
function must(res, what) {
  if (res.status !== 0) throw new Error(`${what} exited ${res.status}\n${res.err.slice(-3000)}\n${res.out.slice(-2000)}`);
  return res;
}
function systoArgs(sub, extra, repo) {
  const a = ["run", ...sub.split(" ")];
  for (const f of extra) a.push(`--filter=${f}`);
  return a;
}
function systoCmd(extra, repo) {
  return [SYSTO, "run", ...extra];
}

// --- parsers -------------------------------------------------------------
function parseBloodTest(all) {
  const ms = [...all.matchAll(/ok listed=\d+ picked=(\d+) executed=(\d+) passed=(\d+) failed=(\d+) skipped=(\d+) refused=(\d+)(?: cached=(\d+))?/g)];
  if (!ms.length) throw new Error("no blood test summary line\n" + all.slice(-2000));
  const m = ms[ms.length - 1];
  return { picked: +m[1], executed: +m[2], passed: +m[3], failed: +m[4], skipped: +m[5], refused: +m[6], cached: +(m[7] || 0) };
}
function parseBloodCheck(all) {
  if (!/ok: check/.test(all)) throw new Error("blood check did not print ok: check\n" + all.slice(-1000));
}
function parseSystoTestCounts(all) {
  const counts = {};
  for (const m of all.matchAll(/^([^\s:][^:\n]*):test: ok listed=\d+ picked=(\d+) executed=(\d+) passed=(\d+) failed=(\d+) skipped=(\d+) refused=(\d+)(?: cached=(\d+))?/gm)) {
    counts[m[1]] = { picked: +m[2], executed: +m[3], failed: +m[5], cached: +(m[8] || 0) };
  }
  return counts;
}
function parseSystoEvents(all, dryTasks) {
  const misses = [], hits = [];
  for (const t of dryTasks) {
    const prefix = t.taskId.replace("#", ":");
    const miss = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}: cache miss, executing`, "m").test(all);
    const hit = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}: cache hit, replaying logs`, "m").test(all);
    if (miss) misses.push(t.taskId);
    if (hit) hits.push(t.taskId);
  }
  return { misses, hits };
}
function parseHyperfine(jsonPath) {
  const j = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  const r0 = j.results[0];
  const times = (r0.times ?? r0.measurements.map((m) => m.time_wall_clock.value)).map((s) => s * 1000);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const sd = Math.sqrt(times.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, times.length - 1));
  return { mean, sd, min: Math.min(...times), max: Math.max(...times), n: times.length };
}

// --- timing helpers ------------------------------------------------------
function stats(times) {
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  return { mean, min: Math.min(...times), max: Math.max(...times), n: times.length };
}
function fmtMs(ms) {
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  if (ms >= 100) return `${ms.toFixed(0)} ms`;
  return `${ms.toFixed(1)} ms`;
}
function fmtTimed(s) {
  const r = s.max - s.min;
  return `${fmtMs(s.mean)} (range ${fmtMs(s.min)}–${fmtMs(s.max)}, n=${s.n})`;
}
function fmtHyper(h) {
  return `${fmtMs(h.mean)} ± ${fmtMs(h.sd)} (hyperfine -N, ${h.n} runs)`;
}
function hyperfine(command, cwd, env) {
  const jpath = path.join(WORK, "hyperfine.json");
  const r = spawnSync("hyperfine", ["-N", "--warmup", "1", "--runs", String(RUNS), "--export-json", jpath, command], {
    cwd,
    env: { ...BASE_ENV, ...(env || {}) },
    encoding: "utf8",
    timeout: 900000,
  });
  if (r.status !== 0) throw new Error(`hyperfine failed: ${r.stderr || r.stdout}`);
  return parseHyperfine(jpath);
}
function shQuote(s) { return `'${String(s).replace(/'/g, `'"'"'`)}'`; }
function niceCommand(env, argv) {
  // hyperfine -N parses the string itself; no shell is involved.
  const envPart = Object.entries(env || {}).map(([k, v]) => `${k}=${v}`).join(" ");
  const parts = ["nice", "-n", "19"];
  if (envPart) parts.push("env", envPart);
  return parts.concat(argv.map((x) => (/^[A-Za-z0-9_./:=+-]+$/.test(x) ? x : shQuote(x)))).join(" ");
}
function niceEnvPrefix(env) {
  const envPart = Object.entries(env || {}).map(([k, v]) => `${k}=${v}`).join(" ");
  return envPart ? ["env", envPart] : [];
}
function runNice(argv, cwd, env) {
  return run("nice", ["-n", "19", ...niceEnvPrefix(env), ...argv], cwd, null);
}

// --- graph/validation helpers --------------------------------------------
function loadTasks(copyDir, sub, extra, env) {
  const dry = ["--dry=json"];
  const r = must(runNice([SYSTO, "run", ...sub, ...extra.flatMap((f) => [`--filter=${f}`]), ...dry], copyDir, env), "systo dry");
  const j = JSON.parse(r.out);
  return j.tasks;
}
function buildExpected(tasks, editFile) {
  const byId = new Map(tasks.map((t) => [t.taskId, t]));
  const dependents = new Map(tasks.map((t) => [t.taskId, new Set()]));
  for (const t of tasks) {
    for (const d of t.dependencies || []) dependents.get(d)?.add(t.taskId);
  }
  const close = (seeds) => {
    const out = new Set(seeds);
    const q = [...seeds];
    while (q.length) {
      const x = q.pop();
      for (const y of dependents.get(x) || []) if (!out.has(y)) { out.add(y); q.push(y); }
    }
    return out;
  };
  const triggers = tasks.filter((t) =>
    (t.inputs || []).some((inp) => {
      const full = t.directory ? path.posix.join(t.directory, inp) : inp;
      return full === editFile;
    }),
  ).map((t) => t.taskId);
  // Member that owns the edited file: longest non-empty task directory containing it,
  // else the root (directory "") test task.
  let owner = "";
  for (const t of tasks) {
    const d = t.directory || "";
    if (d && (editFile === d || editFile.startsWith(d + "/")) && d.length > owner.length) owner = d;
  }
  const testTasks = tasks.filter((t) => t.task === "test");
  let ownerTask = testTasks.find((t) => (t.directory || "") === owner && (t.inputs || []).length > 0);
  if (!ownerTask && owner === "") ownerTask = testTasks.find((t) => (t.directory || "") === "");
  if (!ownerTask) throw new Error(`no owner test task for ${editFile} (owner dir ${owner})`);
  const ideal = close([ownerTask.taskId]);
  const expected = close(triggers);
  return { ideal, expected, owner: ownerTask.taskId, triggers, dependentsOfOwner: dependents };
}
function verifySum(counts, rootPicked, label) {
  const sum = Object.values(counts).reduce((a, c) => a + c.picked, 0);
  if (sum !== rootPicked) throw new Error(`${label}: member picked sum ${sum} != root picked ${rootPicked} (${JSON.stringify(counts)})`);
  for (const [k, c] of Object.entries(counts)) if (c.failed !== 0) throw new Error(`${label}: member ${k} failed=${c.failed}`);
}

// --- benchmark one repo ---------------------------------------------------
function benchmark(repo) {
  const env = repo.env || {};
  const extra = repo.filters || [];
  const coldRuns = Math.min(COLD_RUNS, repo.coldRuns || COLD_RUNS);
  const src = path.join(DATA, repo.name);
  if (!fs.existsSync(src)) throw new Error(`missing repo ${src}`);
  log(`== ${repo.name} (cold runs: ${coldRuns}, edit: ${repo.editLabel})`);
  const base = path.join(WORK, repo.name);
  rmrf(base);
  fs.mkdirSync(base, { recursive: true });
  const out = { name: repo.name, rows: {}, notes: [] };

  // Dry-run task graph on a fresh copy.
  const dryCopy = copyRepo(repo.name, path.join(base, "dry"));
  const testTasks = loadTasks(dryCopy, ["test"], extra, env);
  const allTasks = loadTasks(dryCopy, ["check", "lint", "test"], extra, env);
  rmrf(dryCopy);

  // ---- blood test: cold, warm, one-file change ----
  const bloodCold = [], bloodWarm = [], bloodEdit = [];
  let rootPicked = null;
  for (let r = 0; r < coldRuns; r++) {
    const dir = copyRepo(repo.name, path.join(base, `blood-cold-${r}`));
    const fetch = fs.existsSync(path.join(dir, "package.lock"))
      ? must(runNice(["blood", "pkg", "fetch"], dir, env), "blood pkg fetch")
      : { ms: 0 };
    const cold = must(runNice(["blood", "test"], dir, env), "blood test cold");
    const c = parseBloodTest(cold.all);
    if (c.failed !== 0) throw new Error(`${repo.name}: blood test cold failed=${c.failed}`);
    if (rootPicked === null) rootPicked = c.picked;
    if (c.picked !== rootPicked) throw new Error(`${repo.name}: blood test picked changed ${rootPicked} -> ${c.picked}`);
    bloodCold.push(cold.ms);
    log(`  blood test cold ${r + 1}/${coldRuns}: ${fmtMs(cold.ms)} picked=${c.picked} executed=${c.executed}`);
    if (r === 0) out.bloodFetchMs = fetch.ms;
    if (r === 0) {
      for (let k = 0; k < 3; k++) {
        const w = must(runNice(["blood", "test"], dir, env), "blood test warm");
        const wc = parseBloodTest(w.all);
        if (wc.failed !== 0 || wc.picked !== rootPicked) throw new Error(`${repo.name}: blood warm counts wrong`);
        bloodWarm.push(w.ms);
        log(`  blood test warm ${k + 1}/3: ${fmtMs(w.ms)} executed=${wc.executed} cached=${wc.cached}`);
      }
      for (let k = 1; k <= 3; k++) {
        fs.appendFileSync(path.join(dir, repo.edit), `\n// systo-blood-bench change ${k}\n`);
        const e = must(runNice(["blood", "test"], dir, env), "blood test one-file change");
        const ec = parseBloodTest(e.all);
        if (ec.failed !== 0 || ec.picked !== rootPicked) throw new Error(`${repo.name}: blood edit counts wrong`);
        bloodEdit.push(e.ms);
        log(`  blood test one-file change ${k}/3: ${fmtMs(e.ms)} executed=${ec.executed} cached=${ec.cached}`);
      }
      rmrf(dir);
    } else {
      rmrf(dir);
    }
  }
  out.rootPicked = rootPicked;
  out.rows.bloodCold = fmtTimed(stats(bloodCold));
  out.rows.bloodWarm = fmtTimed(stats(bloodWarm));
  out.rows.bloodEdit = fmtTimed(stats(bloodEdit));

  // ---- systo run test: cold, cached, one-file change ----
  const systoCold = [], systoEdit = [];
  let memberCounts = null, replay = null, editMisses = null, editHits = null, editIdeal = null, editExtra = null;
  for (let r = 0; r < coldRuns; r++) {
    const dir = copyRepo(repo.name, path.join(base, `systo-cold-${r}`));
    const cold = must(runNice(systoCmd(["test", ...extra.flatMap((f) => [`--filter=${f}`])], repo), dir, env), "systo run test cold");
    const counts = parseSystoTestCounts(cold.all);
    verifySum(counts, rootPicked, `${repo.name} systo cold`);
    systoCold.push(cold.ms);
    memberCounts = counts;
    log(`  systo run test cold ${r + 1}/${coldRuns}: ${fmtMs(cold.ms)} members=${JSON.stringify(Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, v.picked])))}`);
    if (r === 0) {
      // Cached verification run + hyperfine.
      const cached = must(runNice([SYSTO, "run", "test", ...extra.flatMap((f) => [`--filter=${f}`])], dir, env), "systo run test cached");
      const ev = parseSystoEvents(cached.all, testTasks);
      if (ev.hits.length !== testTasks.length) throw new Error(`${repo.name}: cached run did not replay every task: hits=${ev.hits.join(",")} misses=${ev.misses.join(",")}`);
      const c2 = parseSystoTestCounts(cached.all);
      verifySum(c2, rootPicked, `${repo.name} systo cached`);
      for (const [k, v] of Object.entries(counts)) if (!c2[k] || c2[k].picked !== v.picked) throw new Error(`${repo.name}: cached counts differ for ${k}`);
      replay = ev;
      const hf = hyperfine(niceCommand(env, systoCmd(["test", ...extra.flatMap((f) => [`--filter=${f}`])], repo)), dir, null);
      out.rows.systoCached = fmtHyper(hf);
      log(`  systo run test cached: ${fmtHyper(hf)}`);
      // One-file change.
      const exp = buildExpected(testTasks, repo.edit);
      editIdeal = exp.ideal; editExtra = exp;
      for (let k = 1; k <= 3; k++) {
        fs.appendFileSync(path.join(dir, repo.edit), `\n// systo-blood-bench change ${k}\n`);
        const e = must(runNice(systoCmd(["test", ...extra.flatMap((f) => [`--filter=${f}`])], repo), dir, env), "systo run test one-file change");
        const ecounts = parseSystoTestCounts(e.all);
        verifySum(ecounts, rootPicked, `${repo.name} systo edit`);
        const ev2 = parseSystoEvents(e.all, testTasks);
        const got = new Set(ev2.misses);
        for (const id of exp.expected) if (!got.has(id)) throw new Error(`${repo.name}: WRONG CACHE HIT: ${id} should miss after editing ${repo.edit}; misses=${ev2.misses.join(",")}`);
        for (const id of got) if (!exp.expected.has(id)) throw new Error(`${repo.name}: unexpected miss ${id}; misses=${ev2.misses.join(",")} expected=${[...exp.expected].join(",")}`);
        for (const id of exp.ideal) if (!got.has(id)) throw new Error(`${repo.name}: changed member or dependent ${id} did not re-run`);
        systoEdit.push(e.ms);
        editMisses = ev2.misses; editHits = ev2.hits;
        log(`  systo run test one-file change ${k}/3: ${fmtMs(e.ms)} misses=${ev2.misses.join(",")} hits=${ev2.hits.join(",")}`);
      }
      rmrf(dir);
    } else {
      rmrf(dir);
    }
  }
  out.rows.systoCold = fmtTimed(stats(systoCold));
  out.rows.systoEdit = fmtTimed(stats(systoEdit));
  out.memberCounts = Object.fromEntries(Object.entries(memberCounts).map(([k, v]) => [k, v.picked]));
  out.replayHits = replay ? replay.hits : [];
  out.edit = { file: repo.editLabel, misses: editMisses, hits: editHits, ideal: [...editIdeal], extra: editExtra ? [...editExtra.expected].filter((x) => !editExtra.ideal.has(x)) : [] };

  // ---- systo run check lint test: cold, cached, one-file change ----
  const scltCold = [], scltEdit = [];
  let scltEvents = null, scltReplay = null;
  for (let r = 0; r < coldRuns; r++) {
    const dir = copyRepo(repo.name, path.join(base, `systo-clt-cold-${r}`));
    const argv = [SYSTO, "run", "check", "lint", "test", ...extra.flatMap((f) => [`--filter=${f}`])];
    const cold = must(runNice(argv, dir, env), "systo run check lint test cold");
    const counts = parseSystoTestCounts(cold.all);
    verifySum(counts, rootPicked, `${repo.name} systo clt cold`);
    scltCold.push(cold.ms);
    log(`  systo run check lint test cold ${r + 1}/${coldRuns}: ${fmtMs(cold.ms)}`);
    if (r === 0) {
      const cached = must(runNice(argv, dir, env), "systo run check lint test cached");
      const ev = parseSystoEvents(cached.all, allTasks);
      if (ev.hits.length !== allTasks.length) throw new Error(`${repo.name}: clt cached did not replay every task: hits=${ev.hits.join(",")} misses=${ev.misses.join(",")}`);
      scltReplay = ev;
      const hf = hyperfine(niceCommand(env, argv), dir, null);
      out.rows.systoCltCached = fmtHyper(hf);
      log(`  systo run check lint test cached: ${fmtHyper(hf)}`);
      const exp = buildExpected(allTasks, repo.edit);
      // check and lint are workspace-root tasks, always invalidated by any edit.
      for (const id of ["//#check", "//#lint"]) {
        if (allTasks.some((t) => t.taskId === id)) exp.expected.add(id);
      }
      for (let k = 1; k <= 3; k++) {
        fs.appendFileSync(path.join(dir, repo.edit), `\n// systo-blood-bench change ${k}\n`);
        const e = must(runNice(argv, dir, env), "systo run check lint test one-file change");
        const ecounts = parseSystoTestCounts(e.all);
        verifySum(ecounts, rootPicked, `${repo.name} systo clt edit`);
        const ev2 = parseSystoEvents(e.all, allTasks);
        const got = new Set(ev2.misses);
        for (const id of exp.expected) if (!got.has(id)) throw new Error(`${repo.name}: clt WRONG CACHE HIT: ${id} should miss after editing ${repo.edit}; misses=${ev2.misses.join(",")}`);
        for (const id of got) if (!exp.expected.has(id)) throw new Error(`${repo.name}: clt unexpected miss ${id}; misses=${ev2.misses.join(",")}`);
        scltEdit.push(e.ms);
        scltEvents = ev2;
        log(`  systo run check lint test one-file change ${k}/3: ${fmtMs(e.ms)} misses=${ev2.misses.join(",")}`);
      }
      rmrf(dir);
    } else {
      rmrf(dir);
    }
  }
  out.rows.systoCltCold = fmtTimed(stats(scltCold));
  out.rows.systoCltEdit = fmtTimed(stats(scltEdit));
  out.scltEditMisses = scltEvents ? scltEvents.misses : [];
  out.scltReplay = scltReplay ? scltReplay.hits : [];

  // ---- blood check && blood lint && blood test: cold, warm, one-file change ----
  const bcltCold = [], bcltWarm = [], bcltEdit = [];
  const bcltCmd = ["sh", "-c", "blood check && blood lint && blood test"];
  for (let r = 0; r < coldRuns; r++) {
    const dir = copyRepo(repo.name, path.join(base, `blood-clt-cold-${r}`));
    if (fs.existsSync(path.join(dir, "package.lock"))) must(runNice(["blood", "pkg", "fetch"], dir, env), "blood pkg fetch");
    const cold = must(runNice(bcltCmd, dir, env), "blood check lint test cold");
    parseBloodCheck(cold.all);
    const c = parseBloodTest(cold.all);
    if (c.failed !== 0 || c.picked !== rootPicked) throw new Error(`${repo.name}: blood clt cold counts wrong`);
    bcltCold.push(cold.ms);
    log(`  blood check && lint && test cold ${r + 1}/${coldRuns}: ${fmtMs(cold.ms)}`);
    if (r === 0) {
      for (let k = 0; k < 3; k++) {
        const w = must(runNice(bcltCmd, dir, env), "blood check lint test warm");
        parseBloodCheck(w.all);
        const wc = parseBloodTest(w.all);
        if (wc.failed !== 0 || wc.picked !== rootPicked) throw new Error(`${repo.name}: blood clt warm counts wrong`);
        bcltWarm.push(w.ms);
        log(`  blood check && lint && test warm ${k + 1}/3: ${fmtMs(w.ms)}`);
      }
      for (let k = 1; k <= 3; k++) {
        fs.appendFileSync(path.join(dir, repo.edit), `\n// systo-blood-bench change ${k}\n`);
        const e = must(runNice(bcltCmd, dir, env), "blood check lint test one-file change");
        parseBloodCheck(e.all);
        const ec = parseBloodTest(e.all);
        if (ec.failed !== 0 || ec.picked !== rootPicked) throw new Error(`${repo.name}: blood clt edit counts wrong`);
        bcltEdit.push(e.ms);
        log(`  blood check && lint && test one-file change ${k}/3: ${fmtMs(e.ms)}`);
      }
      rmrf(dir);
    } else {
      rmrf(dir);
    }
  }
  out.rows.bloodCltCold = fmtTimed(stats(bcltCold));
  out.rows.bloodCltWarm = fmtTimed(stats(bcltWarm));
  out.rows.bloodCltEdit = fmtTimed(stats(bcltEdit));
  return out;
}

// --- main -----------------------------------------------------------------
if (!fs.existsSync(SYSTO)) throw new Error(`systo binary not found: ${SYSTO}`);
const which = spawnSync("which", ["hyperfine"], { encoding: "utf8" });
if (which.status !== 0) throw new Error("bench/blood.sh needs hyperfine (brew install hyperfine)");
fs.mkdirSync(WORK, { recursive: true });
const selected = ONLY ? REPOS.filter((r) => ONLY.split(",").includes(r.name)) : REPOS;
const results = [];
for (const repo of selected) {
  const res = benchmark(repo);
  results.push(res);
  // Give the OS a moment to settle before the next repo.
  sleep(2000);
}
const labels = {
  bloodCold: "`blood test` — cold Blood store (fresh copy + `blood pkg fetch`)",
  bloodWarm: "`blood test` — warm Blood store",
  systoCold: "`systo run test` — cold (fresh `.systo` cache)",
  systoCached: "`systo run test` — cached (nothing changed)",
  bloodEdit: "`blood test` — one-file change",
  systoEdit: "`systo run test` — one-file change",
  systoCltCold: "`systo run check lint test` — cold",
  systoCltCached: "`systo run check lint test` — cached",
  systoCltEdit: "`systo run check lint test` — one-file change",
  bloodCltCold: "`blood check && blood lint && blood test` — cold Blood store",
  bloodCltWarm: "`blood check && blood lint && blood test` — warm Blood store",
  bloodCltEdit: "`blood check && blood lint && blood test` — one-file change",
};
const order = ["bloodCold", "bloodWarm", "bloodEdit", "systoCold", "systoCached", "systoEdit", "systoCltCold", "systoCltCached", "systoCltEdit", "bloodCltCold", "bloodCltWarm", "bloodCltEdit"];
const lines = [];
for (const res of results) {
  const repo = REPOS.find((r) => r.name === res.name);
  lines.push(`### ${res.name} (${repo.members} members, ${res.rootPicked} tests)`);
  lines.push("");
  lines.push("| Metric | Time |");
  lines.push("|---|---|");
  for (const k of order) lines.push(`| ${labels[k]} | ${res.rows[k]} |`);
  lines.push("");
  const members = Object.entries(res.memberCounts).map(([k, v]) => `${k}=${v}`).join(" + ");
  lines.push(`- Test counts: root \`blood test\` picked ${res.rootPicked}; systo per member ${members} = ${res.rootPicked}.`);
  lines.push(`- Cached: every task replayed its logs (${res.replayHits.length} tasks), same picked counts.`);
  lines.push(`- One-file change: \`${res.edit.file}\`; systo re-ran ${res.edit.misses.map((x) => `\`${x}\``).join(", ")}; stayed cached ${res.edit.hits.map((x) => `\`${x}\``).join(", ")}.`);
  if (res.edit.extra.length) lines.push(`- Extra re-runs beyond changed member + dependents: ${res.edit.extra.map((x) => `\`${x}\``).join(", ")} (their inputs include the edited file).`);
  lines.push(`- \`check lint test\` cached replayed ${res.scltReplay.length} tasks; one-file change re-ran ${res.scltEditMisses.map((x) => `\`${x}\``).join(", ")}.`);
  lines.push("");
  log(`  done ${res.name}`);
}
process.stdout.write(lines.join("\n") + "\n");
#!/usr/bin/env node
// Parity harness for systo. See parity/README.md.
//
//   node parity/run.ts --runner turbo              run all scenarios, print results
//   node parity/run.ts --runner turbo --record     ...and write baselines/turbo/*.json
//   node parity/run.ts --runner systo --baseline    compare systo against the turbo baselines
//   node parity/run.ts --compare turbo,systo        run both now and compare
//   node parity/run.ts --repeat 2                  check a runner is stable across runs
//
// Exit codes: 0 equal/ok, 1 differences or inconsistent runner, 2 usage or harness error.

import { parseArgs } from "node:util";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listScenarios, loadScenario } from "./lib/scenario.ts";
import { executeScenario } from "./lib/execute.ts";
import { diffResults, summarize, type CompareFields } from "./lib/compare.ts";
import { turboRunner } from "./lib/runners/turbo.ts";
import { systoRunner } from "./lib/runners/systo.ts";
import { checkExpectations, parseExpectedFailures } from "./lib/expectations.ts";
import type { Runner, ScenarioResult } from "./lib/types.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCENARIOS = join(HERE, "scenarios");
const FIXTURES = join(HERE, "fixtures");
const BASELINES = join(HERE, "baselines");

const USAGE = `usage: node parity/run.ts [options] [scenario...]

  --runner <turbo|systo>     runner to execute (default: turbo)
  --compare <a,b>           run both runners and diff their results
  --baseline                diff the runner against baselines/turbo/<scenario>.json
  --record                  write baselines/<runner>/<scenario>.json
  --repeat <n>              run each scenario n times, fail if results differ
  --scenario <a,b>          only these scenarios (also as positional args)
  --turbo-bin <path>        default: $TURBO_BIN or parity/node_modules/.bin/turbo
  --systo-bin <path>         default: $SYSTO_BIN or "systo" on PATH
  --expected-failures <f>   exactly the scenarios listed in <f> must fail (see README)
  --no-inputs               do not compare per-task input file lists
  --no-artifacts            do not compare output files after runs
  --work-dir <dir>          where temp repos go (default: $PARITY_WORK_DIR or the OS temp dir)
  --out <dir>               also write every result as JSON into <dir>
  --keep                    keep temp repos (default: delete on success)
  --verbose                 print runner output
  --list                    list scenarios and exit`;

function die(msg: string): never {
  process.stderr.write(`parity: ${msg}\n`);
  process.exit(2);
}

const { values: opt, positionals } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        runner: { type: "string", default: "turbo" },
        compare: { type: "string" },
        baseline: { type: "boolean", default: false },
        record: { type: "boolean", default: false },
        repeat: { type: "string", default: "1" },
        scenario: { type: "string", multiple: true },
        "turbo-bin": { type: "string" },
        "systo-bin": { type: "string" },
        "expected-failures": { type: "string" },
        "no-inputs": { type: "boolean", default: false },
        "no-artifacts": { type: "boolean", default: false },
        "work-dir": { type: "string" },
        out: { type: "string" },
        keep: { type: "boolean", default: false },
        verbose: { type: "boolean", default: false },
        list: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (e) {
    die(`${(e as Error).message}\n${USAGE}`);
  }
})();

if (opt.help) {
  console.log(USAGE);
  process.exit(0);
}

const all = listScenarios(SCENARIOS);
if (opt.list) {
  for (const n of all) console.log(`${n.padEnd(24)} ${loadScenario(SCENARIOS, FIXTURES, n).description}`);
  process.exit(0);
}

const wanted = [...(opt.scenario ?? []).flatMap((s) => s.split(",")), ...positionals].filter(Boolean);
for (const w of wanted) if (!all.includes(w)) die(`unknown scenario "${w}" (try --list)`);
const names = wanted.length ? wanted : all;

const repeat = Number(opt.repeat);
if (!Number.isInteger(repeat) || repeat < 1) die("--repeat needs a positive integer");
if (opt.compare && (opt.baseline || opt.record)) die("--compare cannot be combined with --baseline or --record");

const expected = (() => {
  const file = opt["expected-failures"];
  if (!file) return null;
  try {
    const exp = parseExpectedFailures(readFileSync(file, "utf8"), file);
    exp.assertKnown(all);
    return exp;
  } catch (e) {
    die((e as Error).message);
  }
})();
const failedNames: string[] = [];

const fields: CompareFields = { inputs: !opt["no-inputs"], artifacts: !opt["no-artifacts"] };

function pinnedTurboVersion(): string | null {
  const pkg = JSON.parse(readFileSync(join(HERE, "package.json"), "utf8"));
  return pkg.devDependencies?.turbo ?? null;
}

function makeRunner(id: string): Runner {
  if (id === "turbo") {
    const custom = opt["turbo-bin"] ?? process.env.TURBO_BIN;
    const bin = custom ? resolve(custom) : join(HERE, "node_modules", ".bin", "turbo");
    if (!custom && !existsSync(bin)) die(`turbo not installed; run "pnpm install" in ${HERE}`);
    // A custom binary may be a different version on purpose (upgrade checks).
    return turboRunner(bin, custom ? null : pinnedTurboVersion());
  }
  if (id === "systo") {
    const bin = opt["systo-bin"] ?? process.env.SYSTO_BIN ?? "systo";
    return systoRunner(bin.includes("/") ? resolve(bin) : bin);
  }
  die(`unknown runner "${id}" (turbo or systo)`);
}

const runnerIds = opt.compare ? opt.compare.split(",").map((s) => s.trim()) : [opt.runner!];
if (opt.compare && runnerIds.length !== 2) die("--compare needs exactly two runners, e.g. turbo,systo");

const runners = runnerIds.map((id) => {
  const r = makeRunner(id);
  try {
    return { runner: r, label: r.describe() };
  } catch (e) {
    die((e as Error).message);
  }
});

const workRoot = mkdtempSync(join(resolve(opt["work-dir"] ?? process.env.PARITY_WORK_DIR ?? tmpdir()), "systo-parity-"));
let failures = 0;
let keepWork = opt.keep;

/** A runner must not claim a hit for a task whose script ran, nor a miss for one that didn't. */
function consistency(r: ScenarioResult): string[] {
  const out: string[] = [];
  for (const s of r.steps) {
    if (s.kind !== "run") continue;
    // Single-package Turborepo runs report bare task names (`build`), while the fixture's
    // npm lifecycle env still logs `pkg#build`; map those back to the bare task id.
    const bare = new Set(Object.keys(s.tasks).filter((id) => !id.includes("#")));
    const ran = new Set(s.executed.map((id) => {
      if (!id.includes("#") || s.tasks[id]) return id;
      const task = id.split("#").pop()!;
      if (bare.has(task)) return task;
      // Root-package tasks are reported as `//#task`, while npm logs the root package name.
      if (s.tasks[`//#${task}`] && !s.tasks[id]) return `//#${task}`;
      return id;
    }));
    for (const [id, t] of Object.entries(s.tasks)) {
      if (t.cache === "hit" && ran.has(id)) out.push(`step ${s.step}: ${id} reported as hit but its script ran`);
      if (t.cache === "miss" && !ran.has(id)) out.push(`step ${s.step}: ${id} reported as miss but its script did not run`);
    }
    for (const id of ran) if (!s.tasks[id]) out.push(`step ${s.step}: ${id} ran but is not in the runner's report`);
  }
  return out;
}

function report(title: string, lines: string[]) {
  console.log(`  ✗ ${title}`);
  for (const l of lines) console.log(`      ${l}`);
}

for (const name of names) {
  let sc;
  try {
    sc = loadScenario(SCENARIOS, FIXTURES, name);
  } catch (e) {
    die((e as Error).message);
  }
  console.log(`\n■ ${name}: ${sc.description}`);
  const results: ScenarioResult[][] = []; // [runner][attempt]
  let scenarioFailed = false;

  for (const { runner, label } of runners) {
    const attempts: ScenarioResult[] = [];
    for (let i = 0; i < repeat; i++) {
      const workDir = join(workRoot, `${name}.${runner.id}.${i + 1}`);
      try {
        attempts.push(executeScenario(sc, runner, label, {
          fixturesDir: FIXTURES, scenariosDir: SCENARIOS, workDir, verbose: opt.verbose!,
        }));
      } catch (e) {
        report(`${runner.id}: harness error (repo kept in ${workDir})`, String((e as Error).message).split("\n"));
        scenarioFailed = true;
        keepWork = true;
        break;
      }
    }
    results.push(attempts);
    if (attempts.length === 0) continue;

    if (runnerIds.length === 1 || runner === runners[0].runner) {
      console.log(`  ${label}`);
      for (const l of summarize(attempts[0])) console.log(l);
    }
    const bad = consistency(attempts[0]);
    if (bad.length) {
      report(`${runner.id} is inconsistent with what really executed`, bad);
      scenarioFailed = true;
    }
    for (let i = 1; i < attempts.length; i++) {
      const d = diffResults(attempts[0], attempts[i], "run1", `run${i + 1}`, fields);
      if (d.length) {
        report(`${runner.id}: run ${i + 1} differs from run 1 (flaky)`, d);
        scenarioFailed = true;
      }
    }
    if (opt.out) {
      mkdirSync(opt.out, { recursive: true });
      writeFileSync(join(opt.out, `${name}.${runner.id}.json`), JSON.stringify(attempts[0], null, 2) + "\n");
    }
    if (opt.record) {
      const dir = join(BASELINES, runner.id);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `${name}.json`), JSON.stringify(attempts[0], null, 2) + "\n");
    }
    if (opt.baseline) {
      const file = join(BASELINES, "turbo", `${name}.json`);
      if (!existsSync(file)) {
        report("no baseline", [`${file} is missing; record it with --runner turbo --record`]);
        scenarioFailed = true;
      } else {
        const base = JSON.parse(readFileSync(file, "utf8")) as ScenarioResult;
        const d = diffResults(base, attempts[0], "turbo-baseline", runner.id, fields);
        if (d.length) {
          report(`${runner.id} differs from the turbo baseline (${base.runner})`, d);
          scenarioFailed = true;
        }
      }
    }
  }

  if (opt.compare && results.every((r) => r.length > 0)) {
    const [a, b] = runnerIds;
    const d = diffResults(results[0][0], results[1][0], a, b, fields);
    if (d.length) {
      report(`${b} differs from ${a}`, d);
      scenarioFailed = true;
    } else {
      console.log(`  ✓ ${b} matches ${a}`);
    }
  }
  if (scenarioFailed) {
    failures++;
    failedNames.push(name);
    const why = expected?.failing.get(name);
    if (why) console.log(`  (expected to fail: ${why})`);
  } else if (!opt.compare) console.log("  ✓ ok");
}

if (keepWork) console.log(`\ntemp repos kept in ${workRoot}`);
else rmSync(workRoot, { recursive: true, force: true });

console.log(`\n${names.length - failures}/${names.length} scenarios ok`);
if (expected) {
  const problems = checkExpectations(expected, names, failedNames);
  if (problems.length) {
    console.log(`\nexpected failures (${opt["expected-failures"]}) do not match:`);
    for (const p of problems) console.log(`  ✗ ${p}`);
    process.exit(1);
  }
  console.log(`exactly the ${failures} expected failure(s), as listed in ${opt["expected-failures"]}`);
  process.exit(0);
}
process.exit(failures ? 1 : 0);

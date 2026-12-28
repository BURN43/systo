// Self-test of the harness: the systo adapter, --compare and --baseline must
// pass for a correct runner and fail loudly for one that reports a wrong
// cache hit. Uses fake systos that wrap the pinned turbo.
//
//   node parity/test/selftest.ts [--work-dir <dir>]

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const RUN = join(HERE, "..", "run.ts");
const passthrough = process.argv.slice(2);

function parity(args: string[]) {
  const r = spawnSync(process.execPath, [RUN, ...args, ...passthrough], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
}

const lists = mkdtempSync(join(tmpdir(), "systo-parity-selftest-"));
let listCount = 0;
function expectedList(failing: Record<string, string>): string {
  const file = join(lists, `expected-${++listCount}.json`);
  writeFileSync(file, JSON.stringify({ failing }));
  return file;
}

const checks: [string, () => string | null][] = [
  ["correct systo matches all turbo baselines", () => {
    const r = parity(["--runner", "systo", "--systo-bin", join(HERE, "fake-systo.mjs"), "--baseline"]);
    return r.code === 0 ? null : `exit ${r.code}\n${r.out}`;
  }],
  ["--compare turbo,systo passes for a correct systo", () => {
    const r = parity(["--compare", "turbo,systo", "--systo-bin", join(HERE, "fake-systo.mjs"), "edit-package-source", "filter"]);
    return r.code === 0 && r.out.includes("✓ systo matches turbo") ? null : `exit ${r.code}\n${r.out}`;
  }],
  ["a wrong cache hit fails --compare with a readable diff", () => {
    const r = parity(["--compare", "turbo,systo", "--systo-bin", join(HERE, "fake-systo-wrong-hit.mjs"), "edit-package-source"]);
    const want = ["systo differs from turbo", "task web#build:", "cache: turbo=miss  systo=hit", "web#build reported as hit but its script ran"];
    const missing = want.filter((w) => !r.out.includes(w));
    return r.code === 1 && missing.length === 0 ? null : `exit ${r.code}, missing ${JSON.stringify(missing)}\n${r.out}`;
  }],
  ["a wrong cache hit fails --baseline", () => {
    const r = parity(["--runner", "systo", "--systo-bin", join(HERE, "fake-systo-wrong-hit.mjs"), "--baseline", "chain-cold"]);
    return r.code === 1 && r.out.includes("cache: turbo-baseline=miss  systo=hit") ? null : `exit ${r.code}\n${r.out}`;
  }],
  ["--expected-failures accepts a listed failure", () => {
    const r = parity(["--runner", "systo", "--systo-bin", join(HERE, "fake-systo-wrong-hit.mjs"), "--baseline",
      "--expected-failures", expectedList({ "edit-package-source": "wrong hit on purpose" }), "edit-package-source"]);
    return r.code === 0 && r.out.includes("exactly the 1 expected failure(s)") ? null : `exit ${r.code}\n${r.out}`;
  }],
  ["--expected-failures fails on an unlisted failure", () => {
    const r = parity(["--runner", "systo", "--systo-bin", join(HERE, "fake-systo-wrong-hit.mjs"), "--baseline",
      "--expected-failures", expectedList({}), "edit-package-source"]);
    return r.code === 1 && r.out.includes("edit-package-source failed but is not in the expected-failures list")
      ? null : `exit ${r.code}\n${r.out}`;
  }],
  ["--expected-failures fails when a listed scenario passes", () => {
    const r = parity(["--compare", "turbo,systo", "--systo-bin", join(HERE, "fake-systo.mjs"),
      "--expected-failures", expectedList({ "chain-cold": "fixed meanwhile" }), "chain-cold"]);
    return r.code === 1 && r.out.includes("chain-cold now passes: remove it from the expected-failures list")
      ? null : `exit ${r.code}\n${r.out}`;
  }],
  ["--expected-failures rejects an unknown scenario name", () => {
    const r = parity(["--runner", "systo", "--systo-bin", join(HERE, "fake-systo.mjs"),
      "--expected-failures", expectedList({ "no-such-scenario": "typo" }), "chain-cold"]);
    return r.code === 2 && r.out.includes("no-such-scenario is not a scenario") ? null : `exit ${r.code}\n${r.out}`;
  }],
  ["a missing systo binary is a usage error, not a pass", () => {
    const r = parity(["--runner", "systo", "--systo-bin", join(HERE, "does-not-exist"), "chain-cold"]);
    return r.code === 2 ? null : `exit ${r.code}\n${r.out}`;
  }],
];

let failed = 0;
for (const [name, check] of checks) {
  const err = check();
  console.log(`${err ? "✗" : "✓"} ${name}`);
  if (err) {
    failed++;
    console.log(err.replace(/^/gm, "    "));
  }
}
rmSync(lists, { recursive: true, force: true });
process.exit(failed ? 1 : 0);

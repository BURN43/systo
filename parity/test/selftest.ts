// Self-test of the harness: the clot adapter, --compare and --baseline must
// pass for a correct runner and fail loudly for one that reports a wrong
// cache hit. Uses fake clots that wrap the pinned turbo.
//
//   node parity/test/selftest.ts [--work-dir <dir>]

import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const RUN = join(HERE, "..", "run.ts");
const passthrough = process.argv.slice(2);

function parity(args: string[]) {
  const r = spawnSync(process.execPath, [RUN, ...args, ...passthrough], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
}

const checks: [string, () => string | null][] = [
  ["correct clot matches all turbo baselines", () => {
    const r = parity(["--runner", "clot", "--clot-bin", join(HERE, "fake-clot.mjs"), "--baseline"]);
    return r.code === 0 ? null : `exit ${r.code}\n${r.out}`;
  }],
  ["--compare turbo,clot passes for a correct clot", () => {
    const r = parity(["--compare", "turbo,clot", "--clot-bin", join(HERE, "fake-clot.mjs"), "edit-package-source", "filter"]);
    return r.code === 0 && r.out.includes("✓ clot matches turbo") ? null : `exit ${r.code}\n${r.out}`;
  }],
  ["a wrong cache hit fails --compare with a readable diff", () => {
    const r = parity(["--compare", "turbo,clot", "--clot-bin", join(HERE, "fake-clot-wrong-hit.mjs"), "edit-package-source"]);
    const want = ["clot differs from turbo", "task web#build:", "cache: turbo=miss  clot=hit", "web#build reported as hit but its script ran"];
    const missing = want.filter((w) => !r.out.includes(w));
    return r.code === 1 && missing.length === 0 ? null : `exit ${r.code}, missing ${JSON.stringify(missing)}\n${r.out}`;
  }],
  ["a wrong cache hit fails --baseline", () => {
    const r = parity(["--runner", "clot", "--clot-bin", join(HERE, "fake-clot-wrong-hit.mjs"), "--baseline", "chain-cold"]);
    return r.code === 1 && r.out.includes("cache: turbo-baseline=miss  clot=hit") ? null : `exit ${r.code}\n${r.out}`;
  }],
  ["a missing clot binary is a usage error, not a pass", () => {
    const r = parity(["--runner", "clot", "--clot-bin", join(HERE, "does-not-exist"), "chain-cold"]);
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
process.exit(failed ? 1 : 0);

#!/usr/bin/env node
// Stand-in for systo, used only by the harness self-test (test/selftest.ts).
// It runs the pinned turbo and re-emits its results in the systo contract
// (see lib/runners/systo.ts): `.systo/runs/<id>.json` for --summarize, stdout
// for --dry=json. `main(taskId)` (used by fake-systo-wrong-hit.mjs) reports
// that task as a hit when it missed, to prove the harness catches a wrong
// cache hit.

import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export function main(lieAbout = null) {
  const turbo = join(dirname(fileURLToPath(import.meta.url)), "..", "node_modules", ".bin", "turbo");
  const args = process.argv.slice(2);
  if (args[0] === "--version") {
    console.log(`0.0.0-fake (turbo ${spawnSync(turbo, ["--version"], { encoding: "utf8" }).stdout.trim()})`);
    return 0;
  }
  const toContract = (tasks) => ({
    tasks: tasks.map((t) => ({
      taskId: t.taskId,
      script: t.command !== "<NONEXISTENT>",
      failed: (t.execution?.exitCode ?? 0) !== 0,
      cache: { status: t.taskId === lieAbout && t.cache.status === "MISS" ? "HIT" : t.cache.status },
      dependencies: t.dependencies,
      inputs: Object.keys(t.inputs ?? {}),
    })),
  });

  if (args.includes("--dry=json")) {
    const r = spawnSync(turbo, args, { encoding: "utf8" });
    if (r.status !== 0) {
      process.stderr.write(r.stderr);
      return r.status ?? 1;
    }
    console.log(JSON.stringify(toContract(JSON.parse(r.stdout).tasks)));
    return 0;
  }

  const r = spawnSync(turbo, [...args, "--ui=stream"], { stdio: "inherit" });
  const runs = join(".turbo", "runs");
  const file = readdirSync(runs).find((f) => f.endsWith(".json"));
  const summary = JSON.parse(readFileSync(join(runs, file), "utf8"));
  rmSync(runs, { recursive: true, force: true });
  mkdirSync(join(".systo", "runs"), { recursive: true });
  writeFileSync(join(".systo", "runs", "run.json"), JSON.stringify(toContract(summary.tasks)));
  return r.status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());

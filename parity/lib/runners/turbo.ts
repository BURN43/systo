// Turborepo adapter.
//
// Source of truth for `run` steps is the run summary that `turbo run
// --summarize` writes to <repo>/.turbo/runs/<id>.json: it describes the run
// that really happened (cache HIT/MISS per task, dependencies, input files).
// `dry` steps use `turbo run --dry=json` on stdout, which has the same task
// shape but only predicts the cache status. We do not parse the human output:
// its format is not stable and the summary carries everything we compare.

import { readdirSync, readFileSync, rmSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import type { Runner, RunContext, RunnerOutcome, TaskResult } from "../types.ts";

type TurboTask = {
  taskId: string;
  command?: string;
  cache: { status: string };
  dependencies?: string[];
  inputs?: Record<string, string>;
  execution?: { exitCode?: number };
};

function normalizeTasks(tasks: TurboTask[]): Record<string, TaskResult> {
  const out: Record<string, TaskResult> = {};
  for (const t of [...tasks].sort((a, b) => a.taskId.localeCompare(b.taskId))) {
    // The package has no such script: --dry=json lists it, run summaries don't.
    if (t.command === "<NONEXISTENT>") continue;
    const status = t.cache?.status;
    if (status !== "HIT" && status !== "MISS") {
      throw new Error(`turbo reported unknown cache status ${JSON.stringify(status)} for ${t.taskId}`);
    }
    out[t.taskId] = {
      cache: status === "HIT" ? "hit" : "miss",
      failed: (t.execution?.exitCode ?? 0) !== 0,
      dependencies: [...(t.dependencies ?? [])].sort(),
      inputs: t.inputs ? Object.keys(t.inputs).sort() : null,
    };
  }
  return out;
}

export function turboRunner(bin: string, expectedVersion: string | null): Runner {
  const spawn = (args: string[], ctx: RunContext) =>
    spawnSync(bin, ["run", ...args, `--cache-dir=${ctx.cacheDir}`, "--ui=stream"], {
      cwd: ctx.repoDir,
      env: ctx.env,
      encoding: "utf8",
      timeout: 120_000,
      maxBuffer: 64 * 1024 * 1024,
    });

  return {
    id: "turbo",
    describe() {
      const r = spawnSync(bin, ["--version"], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`cannot run ${bin} --version: ${r.error?.message ?? r.stderr}`);
      const version = r.stdout.trim();
      if (expectedVersion && version !== expectedVersion) {
        throw new Error(`turbo at ${bin} is ${version}, but parity/package.json pins ${expectedVersion}`);
      }
      return `turbo ${version}`;
    },

    run(args, ctx): RunnerOutcome {
      const runsDir = join(ctx.repoDir, ".turbo", "runs");
      rmSync(runsDir, { recursive: true, force: true });
      const r = spawn([...args, "--summarize"], ctx);
      if (r.error) throw r.error;
      const files = existsSync(runsDir) ? readdirSync(runsDir).filter((f) => f.endsWith(".json")) : [];
      if (files.length !== 1) {
        throw new Error(`expected one run summary in ${runsDir}, found ${files.length}\n${r.stdout}\n${r.stderr}`);
      }
      const summary = JSON.parse(readFileSync(join(runsDir, files[0]), "utf8"));
      rmSync(runsDir, { recursive: true, force: true });
      return { exitCode: r.status ?? -1, tasks: normalizeTasks(summary.tasks), stdout: r.stdout, stderr: r.stderr };
    },

    dry(args, ctx): RunnerOutcome {
      const r = spawn([...args, "--dry=json"], ctx);
      if (r.error) throw r.error;
      let parsed: { tasks: TurboTask[] };
      try {
        parsed = JSON.parse(r.stdout);
      } catch {
        throw new Error(`turbo --dry=json did not print JSON (exit ${r.status}):\n${r.stdout}\n${r.stderr}`);
      }
      return { exitCode: r.status ?? -1, tasks: normalizeTasks(parsed.tasks), stdout: r.stdout, stderr: r.stderr };
    },
  };
}

// systo adapter.
//
// systo does not exist yet; this adapter fixes the contract it has to meet
// (see parity/README.md, "How systo plugs in"):
//
//   systo run <args> --cache-dir=<dir> --summarize
//     runs the tasks and writes exactly one JSON file to <repo>/.systo/runs/
//   systo run <args> --cache-dir=<dir> --dry=json
//     prints one JSON document to stdout and runs nothing
//
// Both documents contain at least:
//
//   { "tasks": [ { "taskId": "web#build",
//                  "cache": { "status": "HIT" | "MISS" },
//                  "failed": false,
//                  "dependencies": ["lib-ui#build"],
//                  "inputs": ["package.json", "src/index.ts"] } ] }
//
// `failed` is true when the task's command exited non-zero (false in dry
// runs). `inputs` are file paths relative to the package directory (a list,
// or an object keyed by path as turbo does). Tasks for packages without the
// script are omitted or carry `"script": false`. systo's documented format may
// carry more; if it ends up shaped differently, change only `toTaskResults`.

import { readdirSync, readFileSync, rmSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import type { Runner, RunContext, RunnerOutcome, TaskResult } from "../types.ts";

function toTaskResults(doc: any, source: string): Record<string, TaskResult> {
  if (!doc || !Array.isArray(doc.tasks)) throw new Error(`${source}: no "tasks" array`);
  const out: Record<string, TaskResult> = {};
  for (const t of doc.tasks) {
    if (t.script === false) continue; // package has no such script: not compared
    if (typeof t.failed !== "boolean") throw new Error(`${source}: task ${t.taskId} has no boolean "failed"`);
    const status = typeof t.cache === "string" ? t.cache.toUpperCase() : t.cache?.status;
    if (status !== "HIT" && status !== "MISS") {
      throw new Error(`${source}: task ${t.taskId} has cache status ${JSON.stringify(status)}`);
    }
    const inputs = Array.isArray(t.inputs) ? t.inputs : t.inputs ? Object.keys(t.inputs) : null;
    out[t.taskId] = {
      cache: status === "HIT" ? "hit" : "miss",
      failed: t.failed,
      dependencies: [...(t.dependencies ?? [])].sort(),
      inputs: inputs ? [...inputs].sort() : null,
    };
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

export function systoRunner(bin: string): Runner {
  const spawn = (args: string[], ctx: RunContext) =>
    spawnSync(bin, ["run", ...args, `--cache-dir=${ctx.cacheDir}`], {
      cwd: ctx.repoDir,
      env: ctx.env,
      encoding: "utf8",
      timeout: 120_000,
      maxBuffer: 64 * 1024 * 1024,
    });

  return {
    id: "systo",
    describe() {
      const r = spawnSync(bin, ["--version"], { encoding: "utf8" });
      if (r.error || r.status !== 0) {
        throw new Error(`cannot run "${bin} --version" (set SYSTO_BIN or --systo-bin): ${r.error?.message ?? r.stderr}`);
      }
      return `systo ${r.stdout.trim()}`;
    },

    run(args, ctx): RunnerOutcome {
      const runsDir = join(ctx.repoDir, ".systo", "runs");
      rmSync(runsDir, { recursive: true, force: true });
      const r = spawn([...args, "--summarize"], ctx);
      if (r.error) throw r.error;
      const files = existsSync(runsDir) ? readdirSync(runsDir).filter((f) => f.endsWith(".json")) : [];
      if (files.length !== 1) {
        throw new Error(`expected one run summary in ${runsDir}, found ${files.length}\n${r.stdout}\n${r.stderr}`);
      }
      const file = join(runsDir, files[0]);
      const tasks = toTaskResults(JSON.parse(readFileSync(file, "utf8")), file);
      rmSync(runsDir, { recursive: true, force: true });
      return { exitCode: r.status ?? -1, tasks, stdout: r.stdout, stderr: r.stderr };
    },

    dry(args, ctx): RunnerOutcome {
      const r = spawn([...args, "--dry=json"], ctx);
      if (r.error) throw r.error;
      let doc: unknown;
      try {
        doc = JSON.parse(r.stdout);
      } catch {
        throw new Error(`systo --dry=json did not print JSON (exit ${r.status}):\n${r.stdout}\n${r.stderr}`);
      }
      return { exitCode: r.status ?? -1, tasks: toTaskResults(doc, "systo --dry=json"), stdout: r.stdout, stderr: r.stderr };
    },
  };
}

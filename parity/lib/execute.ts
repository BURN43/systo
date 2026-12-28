import { appendFileSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Runner, Scenario, ScenarioResult, StepResult } from "./types.ts";
import { GIT_ENV, materialize, snapshotArtifacts, takeExecLog } from "./workspace.ts";

/**
 * The environment every runner starts from. Nothing leaks in from the
 * caller's shell except PATH, so a stray API_URL or CI=1 can't change hashes.
 */
export function baseEnv(homeDir: string): Record<string, string> {
  return {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: homeDir,
    TMPDIR: process.env.TMPDIR ?? "/tmp",
    LANG: "C",
    NO_COLOR: "1",
    TURBO_TELEMETRY_DISABLED: "1",
    TURBO_NO_UPDATE_NOTIFIER: "1",
    DO_NOT_TRACK: "1",
    ...GIT_ENV,
  };
}

export type ExecuteOptions = {
  fixturesDir: string;
  scenariosDir: string;
  /** Fresh directory for this scenario run; repo, cache and home go inside. */
  workDir: string;
  verbose: boolean;
};

export function executeScenario(sc: Scenario, runner: Runner, runnerLabel: string, opts: ExecuteOptions): ScenarioResult {
  const repoDir = join(opts.workDir, "repo");
  const cacheDir = join(opts.workDir, "cache");
  const homeDir = join(opts.workDir, "home");
  mkdirSync(homeDir, { recursive: true });
  materialize(join(opts.fixturesDir, sc.fixture), repoDir);

  const env = { ...baseEnv(homeDir), ...(sc.env ?? {}) };
  const ctx = { repoDir, cacheDir, env };
  const steps: StepResult[] = [];

  sc.steps.forEach((s, i) => {
    const step = i + 1;
    const repoPath = (p: string) => join(repoDir, p);
    if ("run" in s) {
      takeExecLog(repoDir);
      const r = runner.run(s.run, ctx);
      if (opts.verbose) process.stderr.write(r.stdout + r.stderr);
      steps.push({
        step, kind: "run", args: s.run, exitCode: r.exitCode, tasks: r.tasks,
        executed: takeExecLog(repoDir), artifacts: snapshotArtifacts(repoDir),
      });
    } else if ("dry" in s) {
      const r = runner.dry(s.dry, ctx);
      if (opts.verbose) process.stderr.write(r.stderr);
      steps.push({ step, kind: "dry", args: s.dry, exitCode: r.exitCode, tasks: r.tasks });
      // A dry run must not execute anything.
      const executed = takeExecLog(repoDir);
      if (executed.length) throw new Error(`step ${step}: dry run executed ${executed.join(", ")}`);
    } else if ("write" in s) {
      mkdirSync(dirname(repoPath(s.write)), { recursive: true });
      writeFileSync(repoPath(s.write), s.content);
      steps.push({ step, kind: "edit", description: `write ${s.write}` });
    } else if ("append" in s) {
      if (!existsSync(repoPath(s.append))) throw new Error(`step ${step}: append to missing file ${s.append}`);
      appendFileSync(repoPath(s.append), s.content);
      steps.push({ step, kind: "edit", description: `append ${s.append}` });
    } else if ("copy" in s) {
      mkdirSync(dirname(repoPath(s.to)), { recursive: true });
      copyFileSync(join(opts.scenariosDir, s.copy), repoPath(s.to));
      steps.push({ step, kind: "edit", description: `copy ${s.copy} -> ${s.to}` });
    } else if ("delete" in s) {
      if (!existsSync(repoPath(s.delete))) throw new Error(`step ${step}: delete of missing path ${s.delete}`);
      rmSync(repoPath(s.delete), { recursive: true, force: true });
      steps.push({ step, kind: "edit", description: `delete ${s.delete}` });
    } else if ("setEnv" in s) {
      Object.assign(env, s.setEnv);
      const pairs = Object.entries(s.setEnv).map(([k, v]) => `${k}=${v}`);
      steps.push({ step, kind: "edit", description: `env ${pairs.join(" ")}` });
    } else if ("unsetEnv" in s) {
      for (const k of s.unsetEnv) delete env[k];
      steps.push({ step, kind: "edit", description: `unset ${s.unsetEnv.join(" ")}` });
    } else if ("read" in s) {
      const p = repoPath(s.read);
      steps.push({ step, kind: "read", path: s.read, content: existsSync(p) ? readFileSync(p, "utf8") : null });
    }
  });

  return { scenario: sc.name, runner: runnerLabel, steps };
}

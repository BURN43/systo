// Shared types for the parity harness. Everything here is runner-independent:
// turbo and systo results are both normalized into `ScenarioResult`.

/** One step of a scenario, as written in scenarios/*.json. */
export type Step =
  | { run: string[]; note?: string } // `<runner> run <args...>`, really executes tasks
  | { dry: string[]; note?: string } // `<runner> run <args...> --dry=json`, predicts only
  | { write: string; content: string; note?: string } // create/overwrite a file
  | { append: string; content: string; note?: string } // append to a file
  | { copy: string; to: string; note?: string } // copy scenarios/<copy> to repo/<to>
  | { delete: string; note?: string } // rm -rf repo/<delete>
  | { setEnv: Record<string, string>; note?: string } // env for later run/dry steps
  | { unsetEnv: string[]; note?: string }
  | { read: string; note?: string }; // record a file's content (null if missing)

export type Scenario = {
  /** File name without .json; filled in by the loader. */
  name: string;
  description: string;
  /** Directory name under fixtures/. */
  fixture: string;
  /** Env set before the first step (on top of the harness base env). */
  env?: Record<string, string>;
  steps: Step[];
};

export type CacheStatus = "hit" | "miss";

/**
 * What a runner says about one task in one run. Tasks whose package has no
 * such script are not included (turbo lists them in --dry=json as
 * "<NONEXISTENT>" but leaves them out of run summaries).
 */
export type TaskResult = {
  cache: CacheStatus;
  /** The task's command failed (non-zero exit). Always false in dry steps. */
  failed: boolean;
  /** Direct task dependencies as `pkg#task`, sorted. */
  dependencies: string[];
  /** Input files, paths relative to the package directory, sorted. null = runner did not report. */
  inputs: string[] | null;
};

/** What the harness itself observed for a step (runner-independent truth). */
export type StepResult =
  | {
      step: number;
      kind: "run";
      args: string[];
      exitCode: number;
      tasks: Record<string, TaskResult>;
      /** `pkg#task` whose script really executed (from the fixture exec log), sorted. */
      executed: string[];
      /** Git-ignored files in the repo after the run (build outputs), path -> sha256 prefix. */
      artifacts: Record<string, string>;
    }
  | {
      step: number;
      kind: "dry";
      args: string[];
      exitCode: number;
      tasks: Record<string, TaskResult>;
    }
  | { step: number; kind: "read"; path: string; content: string | null }
  | { step: number; kind: "edit"; description: string };

export type ScenarioResult = {
  scenario: string;
  /** Free-form runner id + version, not compared. */
  runner: string;
  steps: StepResult[];
};

/** Raw outcome of one runner invocation, before the harness adds its observations. */
export type RunnerOutcome = {
  exitCode: number;
  tasks: Record<string, TaskResult>;
  stdout: string;
  stderr: string;
};

export type RunContext = {
  repoDir: string;
  cacheDir: string;
  env: Record<string, string>;
};

/** A runner adapter turns `run`/`dry` steps into normalized task results. */
export type Runner = {
  id: string;
  /** e.g. "turbo 2.11.17"; checked once before scenarios run. */
  describe(): string;
  run(args: string[], ctx: RunContext): RunnerOutcome;
  dry(args: string[], ctx: RunContext): RunnerOutcome;
};

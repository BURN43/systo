import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

/** Written by the fixture scripts (tools/*.mjs): one `pkg#task` line per real execution. */
export const EXEC_LOG = ".parity-exec.log";

/** Paths never reported as artifacts: runner state, installs and the exec log. */
const NOT_ARTIFACTS = [/(^|\/)\.turbo\//, /(^|\/)\.systo\//, /(^|\/)node_modules\//, /^\.parity-exec\.log$/];

/** Env that makes git deterministic and independent of the user's config. */
export const GIT_ENV: Record<string, string> = {
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_AUTHOR_NAME: "parity",
  GIT_AUTHOR_EMAIL: "parity@example.invalid",
  GIT_AUTHOR_DATE: "2000-01-01T00:00:00Z",
  GIT_COMMITTER_NAME: "parity",
  GIT_COMMITTER_EMAIL: "parity@example.invalid",
  GIT_COMMITTER_DATE: "2000-01-01T00:00:00Z",
};

function git(cwd: string, args: string[]): string {
  const r = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin", ...GIT_ENV },
  });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed in ${cwd}:\n${r.stderr}`);
  return r.stdout;
}

/**
 * Copies fixtures/<name> to `repoDir`, then makes one commit with fixed
 * author, committer and dates, so the commit and all file hashes are the
 * same on every run.
 */
export function materialize(fixtureDir: string, repoDir: string): string {
  rmSync(repoDir, { recursive: true, force: true });
  mkdirSync(repoDir, { recursive: true });
  cpSync(fixtureDir, repoDir, {
    recursive: true,
    filter: (src) => !/(^|\/)(node_modules|\.turbo|\.systo|dist|out)(\/|$)/.test(src.slice(fixtureDir.length)),
  });
  git(repoDir, ["init", "-q", "-b", "main"]);
  git(repoDir, ["add", "-A"]);
  git(repoDir, ["commit", "-q", "--no-gpg-sign", "-m", "fixture"]);
  return git(repoDir, ["rev-parse", "HEAD"]).trim();
}

/** Returns the sorted `pkg#task` lines of the exec log and empties it. */
export function takeExecLog(repoDir: string): string[] {
  const p = join(repoDir, EXEC_LOG);
  if (!existsSync(p)) return [];
  const lines = readFileSync(p, "utf8").split("\n").filter(Boolean).sort();
  writeFileSync(p, "");
  return lines;
}

/** Git-ignored files (build outputs) with a content hash prefix. */
export function snapshotArtifacts(repoDir: string): Record<string, string> {
  const out = git(repoDir, ["ls-files", "-z", "--others", "--ignored", "--exclude-standard"]);
  const files = out.split("\0").filter((f) => f && !NOT_ARTIFACTS.some((re) => re.test(f))).sort();
  const result: Record<string, string> = {};
  for (const f of files) {
    result[f] = createHash("sha256").update(readFileSync(join(repoDir, f))).digest("hex").slice(0, 12);
  }
  return result;
}

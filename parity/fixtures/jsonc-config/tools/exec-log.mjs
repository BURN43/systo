// Records that a task really executed, so the harness can check that a
// reported cache hit did not run the script. Appends `pkg#task` to
// <repo>/.parity-exec.log (git-ignored, outside every package).
import { appendFileSync } from "node:fs";

export function logExecution() {
  const line = `${process.env.npm_package_name}#${process.env.npm_lifecycle_event}\n`;
  appendFileSync(new URL("../.parity-exec.log", import.meta.url), line);
}

// Tiny tasks for the "options" fixture. Usage: node task.mjs <gen|typecheck|bundle|check>
//   bundle: writes dist/main.txt (kept as output) and dist/tmp/scratch.txt (excluded output)
//   check:  fails if a file named FAIL exists in the package
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { logExecution } from "./exec-log.mjs";

logExecution();
const task = process.argv[2];
const src = readdirSync("src").sort().map((f) => readFileSync(join("src", f), "utf8")).join("");
if (task === "bundle") {
  mkdirSync("dist/tmp", { recursive: true });
  writeFileSync("dist/main.txt", `${src}PASS_VAR=${process.env.PASS_VAR ?? "<unset>"}\nGLOBAL_VAR=${process.env.GLOBAL_VAR ?? "<unset>"}\n`);
  writeFileSync("dist/tmp/scratch.txt", "not an output\n");
} else if (task === "check" && existsSync("FAIL")) {
  console.error("check failed: FAIL exists");
  process.exit(1);
}
console.log(`${task} ok`);

// Tiny "lint"/"test": reads src/ and prints a line. Writes nothing.
import { readdirSync } from "node:fs";
import { logExecution } from "./exec-log.mjs";

logExecution();
console.log(`${process.env.npm_lifecycle_event}: ${readdirSync("src").length} file(s) ok`);

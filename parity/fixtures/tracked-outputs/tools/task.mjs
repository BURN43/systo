// Tiny task: writes dist/out.js and logs that it ran.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { logExecution } from "./exec-log.mjs";

logExecution();
const src = readFileSync("src/index.ts", "utf8");
mkdirSync("build", { recursive: true });
writeFileSync("build/out.js", `export const built = ${JSON.stringify(src)};\n`);
console.log("build ok");

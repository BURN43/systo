// Tiny, deterministic "build": concatenates src/ into <outDir>/index.txt and
// records which env vars the task could see. Usage: node build.mjs [outDir]
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { logExecution } from "./exec-log.mjs";

logExecution();
const outDir = process.argv[2] ?? "dist";
const files = readdirSync("src").sort();
const body = files.map((f) => `--- ${f}\n${readFileSync(join("src", f), "utf8")}`).join("");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "index.txt"), body);
const seen = ["API_URL", "DOCS_VAR", "UNDECLARED_VAR"]
  .map((k) => `${k}=${process.env[k] ?? "<unset>"}`)
  .join("\n");
writeFileSync(join(outDir, "env.txt"), seen + "\n");
console.log(`built ${files.length} file(s) into ${outDir}`);

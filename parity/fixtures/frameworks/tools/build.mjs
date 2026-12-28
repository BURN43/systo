// Tiny "build": copies src/ into dist/index.txt and records which framework
// variables the task could see.
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { logExecution } from "./exec-log.mjs";

logExecution();
const files = readdirSync("src").sort();
const body = files.map((f) => `--- ${f}\n${readFileSync(join("src", f), "utf8")}`).join("");
mkdirSync("dist", { recursive: true });
writeFileSync(join("dist", "index.txt"), body);
const seen = ["NEXT_PUBLIC_API", "VITE_API", "VITE_SECRET_KEY", "GATSBY_API"]
  .map((k) => `${k}=${process.env[k] ?? "<unset>"}`)
  .join("\n");
writeFileSync(join("dist", "env.txt"), seen + "\n");

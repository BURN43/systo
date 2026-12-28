import { mkdirSync, writeFileSync } from "node:fs";
import { logExecution } from "./exec-log.mjs";
logExecution();
mkdirSync(".next", { recursive: true });
writeFileSync(".next/index.txt", "built\n");

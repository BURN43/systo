import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
appendFileSync(new URL("../.parity-exec.log", import.meta.url), "//#build\n");
mkdirSync("packages/playground/dist", { recursive: true });
writeFileSync("packages/playground/dist/built.txt", "built\n");

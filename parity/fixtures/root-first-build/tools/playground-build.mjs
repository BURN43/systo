import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
appendFileSync(new URL("../.parity-exec.log", import.meta.url), "playground#build\n");
readFileSync("dist/built.txt");
writeFileSync("dist/playground.txt", "playground\n");

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { appName } from "../src/app.ts";

const rust = spawnSync("../rust-core/target/release/rust-core", [], { encoding: "utf8" });
if (rust.status !== 0) {
  console.error(rust.stderr);
  process.exit(1);
}
mkdirSync("dist", { recursive: true });
const message = `${appName} says: ${rust.stdout.trim()}\n`;
writeFileSync("dist/bundle.txt", message);
console.log(`built dist/bundle.txt: ${message.trim()}`);

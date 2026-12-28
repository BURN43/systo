import { readFileSync } from "node:fs";

const built = readFileSync("dist/bundle.txt", "utf8");
if (!built.includes("hello from rust-core")) {
  throw new Error(`unexpected bundle: ${built}`);
}
console.log("web test ok");

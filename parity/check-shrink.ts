#!/usr/bin/env node
// Fails if parity/expected-failures.json lists a scenario that existed in
// <base-ref> and was not listed there: the list may only shrink. Scenarios
// that are new since <base-ref> may be listed.
//
//   node parity/check-shrink.ts <base-ref>
//
// Exit codes: 0 ok, 1 the list grew, 2 usage or git error.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkShrink, parseExpectedFailures } from "./lib/expectations.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const LIST = "parity/expected-failures.json";

const ref = process.argv[2];
if (!ref || process.argv.length > 3) {
  process.stderr.write("usage: node parity/check-shrink.ts <base-ref>\n");
  process.exit(2);
}

function git(args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd: HERE, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch {
    return null;
  }
}

if (git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]) === null) {
  process.stderr.write(`parity: unknown git ref "${ref}"\n`);
  process.exit(2);
}
const head = parseExpectedFailures(readFileSync(join(HERE, "expected-failures.json"), "utf8"), LIST);
const baseText = git(["show", `${ref}:${LIST}`]);
if (baseText === null) {
  console.log(`${ref} has no ${LIST}: nothing to compare`);
  process.exit(0);
}
const base = parseExpectedFailures(baseText, `${ref}:${LIST}`);
// --full-tree: without it ls-tree filters by the cwd (parity/) and lists nothing.
const tree = git(["ls-tree", "--full-tree", "--name-only", `${ref}:parity/scenarios`]);
if (!tree) {
  process.stderr.write(`parity: cannot list parity/scenarios in ${ref}\n`);
  process.exit(2);
}
const baseScenarios = tree
  .split("\n")
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.slice(0, -".json".length));

const problems = checkShrink(base, head, baseScenarios);
for (const p of problems) console.log(`✗ ${p}`);
console.log(`${LIST}: ${base.failing.size} in ${ref}, ${head.failing.size} now`);
process.exit(problems.length ? 1 : 0);

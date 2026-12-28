#!/usr/bin/env node
// Builds publishable npm package dirs from release assets.
//
//   node npm/scripts/stage.mjs --version 1.2.3 --dist DIR --out DIR [--allow-missing]
//
// DIR (--dist) holds systo-macos-arm64, systo-linux-x64, systo-linux-arm64 and
// SHA256SUMS, as produced by .github/workflows/release.yml. Every binary is
// checked against SHA256SUMS. --out receives:
//   systo/                 the package users install (launcher, bin `systo`)
//   systo-<os>-<cpu>/      one package per platform holding bin/systo
// Publish the platform packages first, then systo.
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

// release asset target -> npm package suffix (process.platform-process.arch)
export const PLATFORMS = {
  "macos-arm64": { os: "darwin", cpu: "arm64" },
  "linux-x64": { os: "linux", cpu: "x64" },
  "linux-arm64": { os: "linux", cpu: "arm64" },
};

const here = dirname(fileURLToPath(import.meta.url));
const template = resolve(here, "..", "systo");
const legal = ["LICENSE", "THIRD-PARTY-NOTICES.md"].map((f) => [f, resolve(here, "..", "..", f)]);
const copyLegal = (dir) => { for (const [f, src] of legal) cpSync(src, join(dir, f)); };

function die(msg) {
  process.stderr.write(`stage: error: ${msg}\n`);
  process.exit(1);
}

const { values } = parseArgs({
  options: {
    version: { type: "string" },
    dist: { type: "string" },
    out: { type: "string" },
    "allow-missing": { type: "boolean", default: false },
  },
});
if (!values.version || !values.dist || !values.out) die("usage: stage.mjs --version X.Y.Z --dist DIR --out DIR [--allow-missing]");

const version = values.version.replace(/^v/, "");
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) die(`version "${values.version}" is not semver`);

const dist = resolve(values.dist);
const out = resolve(values.out);
if (existsSync(out)) die(`${out} already exists`);

const sumsFile = join(dist, "SHA256SUMS");
if (!existsSync(sumsFile)) die(`missing ${sumsFile}`);
const sums = new Map();
for (const line of readFileSync(sumsFile, "utf8").split("\n")) {
  const m = line.match(/^([0-9a-f]{64}) [ *]?(\S+)$/);
  if (m) sums.set(m[2], m[1]);
}

const base = JSON.parse(readFileSync(join(template, "package.json"), "utf8"));
const shared = { license: base.license, repository: base.repository, homepage: base.homepage };
const optionalDependencies = {};

for (const [target, { os, cpu }] of Object.entries(PLATFORMS)) {
  const asset = `systo-${target}`;
  const src = join(dist, asset);
  const name = `systo-${os}-${cpu}`;
  optionalDependencies[name] = version;
  if (!existsSync(src)) {
    if (values["allow-missing"]) continue;
    die(`missing ${asset} in ${dist}`);
  }
  const expected = sums.get(asset);
  if (!expected) die(`no checksum for ${asset} in SHA256SUMS`);
  const actual = createHash("sha256").update(readFileSync(src)).digest("hex");
  if (actual !== expected) die(`checksum mismatch for ${asset}: expected ${expected}, got ${actual}`);

  const dir = join(out, name);
  mkdirSync(join(dir, "bin"), { recursive: true });
  cpSync(src, join(dir, "bin", "systo"));
  chmodSync(join(dir, "bin", "systo"), 0o755);
  const pkg = {
    name,
    version,
    description: `The systo binary for ${os} ${cpu}. Install systo instead.`,
    ...shared,
    os: [os],
    cpu: [cpu],
    files: ["bin/systo", "LICENSE", "THIRD-PARTY-NOTICES.md"],
    preferUnplugged: true,
  };
  writeFileSync(join(dir, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
  copyLegal(dir);
  writeFileSync(join(dir, "README.md"), `# ${name}\n\nThe \`systo\` binary for ${os} ${cpu}. Install [systo](https://www.npmjs.com/package/systo) instead; it picks this package for you.\n`);
}

const mainDir = join(out, "systo");
cpSync(template, mainDir, { recursive: true });
copyLegal(mainDir);
writeFileSync(
  join(mainDir, "package.json"),
  JSON.stringify({ ...base, version, optionalDependencies }, null, 2) + "\n",
);
process.stdout.write(`staged ${version} in ${out}\n`);

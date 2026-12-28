// node --test npm/test/
// Seam: `node npm/scripts/stage.mjs` as a command. Given release assets
// (clot-<target> + SHA256SUMS), it writes publishable package dirs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, readFileSync, statSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const STAGE = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "stage.mjs");
const TARGETS = ["macos-arm64", "linux-x64", "linux-arm64"];

function fakeRelease(targets = TARGETS, { corrupt } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "clot-stage-dist-"));
  const sums = [];
  for (const t of targets) {
    const body = `#!/bin/sh\necho fake ${t}\n`;
    writeFileSync(join(dir, `clot-${t}`), body, { mode: 0o755 });
    sums.push(`${createHash("sha256").update(body).digest("hex")}  clot-${t}`);
  }
  writeFileSync(join(dir, "SHA256SUMS"), sums.join("\n") + "\n");
  if (corrupt) writeFileSync(join(dir, `clot-${corrupt}`), "tampered", { mode: 0o755 });
  return dir;
}

function stage(dist, version, extra = []) {
  const out = mkdtempSync(join(tmpdir(), "clot-stage-out-"));
  rmSync(out, { recursive: true });
  const r = spawnSync(process.execPath, [STAGE, "--version", version, "--dist", dist, "--out", out, ...extra], {
    encoding: "utf8",
  });
  return { out, ...r };
}

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

test("stages clot-run plus one package per platform, all at the release version", () => {
  const { out, status, stderr } = stage(fakeRelease(), "1.2.3");
  assert.equal(status, 0, stderr);

  const main = readJson(join(out, "clot-run", "package.json"));
  assert.equal(main.name, "clot-run");
  assert.equal(main.version, "1.2.3");
  assert.deepEqual(main.bin, { clot: "bin/clot.js" });
  assert.deepEqual(main.optionalDependencies, {
    "clot-run-darwin-arm64": "1.2.3",
    "clot-run-linux-x64": "1.2.3",
    "clot-run-linux-arm64": "1.2.3",
  });
  assert.ok(existsSync(join(out, "clot-run", "bin", "clot.js")));

  const expect = {
    "clot-run-darwin-arm64": ["darwin", "arm64", "macos-arm64"],
    "clot-run-linux-x64": ["linux", "x64", "linux-x64"],
    "clot-run-linux-arm64": ["linux", "arm64", "linux-arm64"],
  };
  for (const [name, [os, cpu, target]] of Object.entries(expect)) {
    const pkg = readJson(join(out, name, "package.json"));
    assert.equal(pkg.name, name);
    assert.equal(pkg.version, "1.2.3");
    assert.deepEqual(pkg.os, [os]);
    assert.deepEqual(pkg.cpu, [cpu]);
    const bin = join(out, name, "bin", "clot");
    assert.equal(readFileSync(bin, "utf8"), `#!/bin/sh\necho fake ${target}\n`);
    assert.ok(statSync(bin).mode & 0o111, `${bin} is executable`);
  }
});

test("a leading v in the version is dropped (tag v1.2.3 -> 1.2.3)", () => {
  const { out, status, stderr } = stage(fakeRelease(), "v1.2.3");
  assert.equal(status, 0, stderr);
  assert.equal(readJson(join(out, "clot-run", "package.json")).version, "1.2.3");
});

test("refuses a binary whose sha256 does not match SHA256SUMS", () => {
  const { status, stderr } = stage(fakeRelease(TARGETS, { corrupt: "linux-x64" }), "1.2.3");
  assert.notEqual(status, 0);
  assert.match(stderr, /checksum mismatch.*clot-linux-x64/);
});

test("refuses a missing platform binary unless --allow-missing", () => {
  const dist = fakeRelease(["macos-arm64"]);
  const strict = stage(dist, "1.2.3");
  assert.notEqual(strict.status, 0);
  assert.match(strict.stderr, /missing clot-linux-x64/);

  const loose = stage(dist, "1.2.3", ["--allow-missing"]);
  assert.equal(loose.status, 0, loose.stderr);
  assert.ok(existsSync(join(loose.out, "clot-run-darwin-arm64", "bin", "clot")));
  assert.ok(!existsSync(join(loose.out, "clot-run-linux-x64")));
});

test("refuses a version that is not semver", () => {
  const { status, stderr } = stage(fakeRelease(), "latest");
  assert.notEqual(status, 0);
  assert.match(stderr, /version/);
});

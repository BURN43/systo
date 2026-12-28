#!/usr/bin/env node
// Starts the prebuilt hemo binary from the platform package npm installed
// alongside hemo (an optionalDependency picked by os/cpu).
"use strict";
const { spawn } = require("node:child_process");

const PACKAGES = {
  "darwin-arm64": "hemo-darwin-arm64",
  "linux-x64": "hemo-linux-x64",
  "linux-arm64": "hemo-linux-arm64",
};

function fail(msg) {
  process.stderr.write(`hemo: ${msg}\n`);
  process.exit(1);
}

function binaryPath() {
  if (process.env.HEMO_BINARY) return process.env.HEMO_BINARY;
  const key = `${process.platform}-${process.arch}`;
  const pkg = PACKAGES[key];
  if (!pkg) fail(`no prebuilt hemo for ${key}. Prebuilt: ${Object.keys(PACKAGES).join(", ")}.`);
  try {
    return require.resolve(`${pkg}/bin/hemo`);
  } catch {
    fail(
      `the package ${pkg} is not installed. It is an optional dependency of hemo; ` +
        `reinstall without --no-optional / --omit=optional, or install hemo with ` +
        `https://github.com/BURN43/hemo/blob/main/install.sh`,
    );
  }
}

const child = spawn(binaryPath(), process.argv.slice(2), { stdio: "inherit" });

// Ctrl-C reaches hemo directly (same process group); stay alive until hemo has
// cleaned up. Signals sent only to this wrapper are passed on to hemo.
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"];
const forward = (sig) => {
  if (sig !== "SIGINT" && sig !== "SIGQUIT") child.kill(sig);
};
for (const sig of SIGNALS) process.on(sig, forward);

child.on("error", (err) => fail(`could not start hemo: ${err.message}`));
child.on("exit", (code, signal) => {
  for (const sig of SIGNALS) process.off(sig, forward);
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});

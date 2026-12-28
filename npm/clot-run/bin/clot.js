#!/usr/bin/env node
// Starts the prebuilt clot binary from the platform package npm installed
// alongside clot-run (an optionalDependency picked by os/cpu).
"use strict";
const { spawn } = require("node:child_process");

const PACKAGES = {
  "darwin-arm64": "clot-run-darwin-arm64",
  "linux-x64": "clot-run-linux-x64",
  "linux-arm64": "clot-run-linux-arm64",
};

function fail(msg) {
  process.stderr.write(`clot-run: ${msg}\n`);
  process.exit(1);
}

function binaryPath() {
  if (process.env.CLOT_BINARY) return process.env.CLOT_BINARY;
  const key = `${process.platform}-${process.arch}`;
  const pkg = PACKAGES[key];
  if (!pkg) fail(`no prebuilt clot for ${key}. Prebuilt: ${Object.keys(PACKAGES).join(", ")}.`);
  try {
    return require.resolve(`${pkg}/bin/clot`);
  } catch {
    fail(
      `the package ${pkg} is not installed. It is an optional dependency of clot-run; ` +
        `reinstall without --no-optional / --omit=optional, or install clot with ` +
        `https://github.com/BURN43/clot/blob/main/install.sh`,
    );
  }
}

const child = spawn(binaryPath(), process.argv.slice(2), { stdio: "inherit" });

// Ctrl-C reaches clot directly (same process group); stay alive until clot has
// cleaned up. Signals sent only to this wrapper are passed on to clot.
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"];
const forward = (sig) => {
  if (sig !== "SIGINT" && sig !== "SIGQUIT") child.kill(sig);
};
for (const sig of SIGNALS) process.on(sig, forward);

child.on("error", (err) => fail(`could not start clot: ${err.message}`));
child.on("exit", (code, signal) => {
  for (const sig of SIGNALS) process.off(sig, forward);
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});

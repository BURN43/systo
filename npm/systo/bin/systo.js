#!/usr/bin/env node
// Starts the prebuilt systo binary from the platform package npm installed
// alongside systo (an optionalDependency picked by os/cpu).
"use strict";
const { spawn } = require("node:child_process");

const PACKAGES = {
  "darwin-arm64": "systo-darwin-arm64",
  "linux-x64": "systo-linux-x64",
  "linux-arm64": "systo-linux-arm64",
};

function fail(msg) {
  process.stderr.write(`systo: ${msg}\n`);
  process.exit(1);
}

function binaryPath() {
  if (process.env.SYSTO_BINARY) return process.env.SYSTO_BINARY;
  const key = `${process.platform}-${process.arch}`;
  const pkg = PACKAGES[key];
  if (!pkg) fail(`no prebuilt systo for ${key}. Prebuilt: ${Object.keys(PACKAGES).join(", ")}.`);
  try {
    return require.resolve(`${pkg}/bin/systo`);
  } catch {
    fail(
      `the package ${pkg} is not installed. It is an optional dependency of systo; ` +
        `reinstall without --no-optional / --omit=optional, or install systo with ` +
        `https://github.com/BURN43/systo/blob/main/install.sh`,
    );
  }
}

const child = spawn(binaryPath(), process.argv.slice(2), { stdio: "inherit" });

// Ctrl-C reaches systo directly (same process group); stay alive until systo has
// cleaned up. Signals sent only to this wrapper are passed on to systo.
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"];
const forward = (sig) => {
  if (sig !== "SIGINT" && sig !== "SIGQUIT") child.kill(sig);
};
for (const sig of SIGNALS) process.on(sig, forward);

child.on("error", (err) => fail(`could not start systo: ${err.message}`));
child.on("exit", (code, signal) => {
  for (const sig of SIGNALS) process.off(sig, forward);
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});

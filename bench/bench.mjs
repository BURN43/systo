// Benchmark harness: systo vs the pinned Turborepo on public monorepos.
// Run through bench/run.sh. Prints progress to stderr and writes bench/RESULTS.md.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
function opt(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
}
const DATA = opt("--data", path.join(os.homedir(), "Downloads", "systo-testdata"));
const RUNS = Number(opt("--runs", "5"));
const COLD_RUNS = Number(opt("--cold-runs", "3"));
const REPOS = ["create-t3-turbo", "langfuse", "documenso", "ui", "monorepo-benchmarks", "next.js", "turborepo", "nuxt", "astro", "prisma", "n8n"];
const WORK = process.env.SYSTO_BENCH_WORK || path.join(ROOT, "bench", ".work");
const OUT = path.join(ROOT, "bench", ".work", "results");
const SYSTO = path.join(ROOT, "out", "systo");
// Native platform binary, not the node_modules/.bin/turbo Node wrapper.
const TURBO = path.join(
  ROOT,
  "parity",
  "node_modules",
  ".pnpm",
  "@turbo+darwin-arm64@2.11.17",
  "node_modules",
  "@turbo",
  "darwin-arm64",
  "bin",
  "turbo",
);
if (!fs.existsSync(TURBO)) throw new Error(`native turbo binary not found: ${TURBO}`);

function log(msg) {
  process.stderr.write(msg + "\n");
}
function run(cmd, cmdArgs, opts = {}) {
  const r = spawnSync(cmd, cmdArgs, { encoding: "utf8", ...opts });
  if (r.status !== 0) {
    throw new Error(`${cmd} ${cmdArgs.join(" ")} exited ${r.status}\n${r.stderr || ""}${r.stdout || ""}`);
  }
  return r.stdout;
}
function pnpmVersion() {
  return run("pnpm", ["--version"]).trim();
}

// Copy with APFS clonefile when available (fast, no extra disk), else cp -R.
function copyRepo(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true });
  const r = spawnSync("cp", ["-Rc", src, dst], { encoding: "utf8" });
  if (r.status !== 0) run("cp", ["-R", src, dst]);
}

// Expand workspace patterns from pnpm-workspace.yaml or package.json workspaces.
// Supports exact paths, `*` and `**` segments.
function workspaceDirs(repo) {
  let patterns = [];
  const yamlPath = path.join(repo, "pnpm-workspace.yaml");
  if (fs.existsSync(yamlPath)) {
    let inPackages = false;
    for (const raw of fs.readFileSync(yamlPath, "utf8").split("\n")) {
      if (/^packages\s*:/.test(raw)) { inPackages = true; continue; }
      if (inPackages) {
        if (/^\S/.test(raw)) break;
        const m = raw.match(/^\s*-\s*['"]?([^'"#]+?)['"]?\s*(?:#.*)?$/);
        if (m) patterns.push(m[1].trim());
      }
    }
  } else {
    const pkg = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8"));
    const ws = pkg.workspaces;
    patterns = Array.isArray(ws) ? ws : ws?.packages ?? [];
  }
  const includes = patterns.filter((p) => !p.startsWith("!"));
  const excludes = patterns.filter((p) => p.startsWith("!")).map((p) => p.slice(1));
  const skip = new Set(["node_modules", ".git"]);
  const expand = (p) => {
    let dirs = [""];
    for (const seg of p.replace(/\/+$/, "").split("/")) {
      if (seg === "**") {
        const out = new Set();
        const walk = (d) => {
          out.add(d);
          for (const e of fs.readdirSync(path.join(repo, d), { withFileTypes: true })) {
            if (e.isDirectory() && !skip.has(e.name)) walk(d ? `${d}/${e.name}` : e.name);
          }
        };
        for (const d of dirs) if (fs.existsSync(path.join(repo, d))) walk(d);
        dirs = [...out];
      } else if (seg === "*") {
        const out = [];
        for (const d of dirs) {
          const abs = path.join(repo, d);
          if (!fs.existsSync(abs)) continue;
          for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
            if (e.isDirectory() && !skip.has(e.name)) out.push(d ? `${d}/${e.name}` : e.name);
          }
        }
        dirs = out;
      } else {
        dirs = dirs.map((d) => (d ? `${d}/${seg}` : seg));
      }
    }
    return dirs.filter((d) => {
      if (!d) return false;
      try {
        JSON.parse(fs.readFileSync(path.join(repo, d, "package.json"), "utf8"));
        return true;
      } catch {
        return false;
      }
    });
  };
  const matches = new Set();
  for (const p of includes) for (const d of expand(p)) matches.add(d);
  for (const ex of excludes) {
    for (const m of [...matches]) {
      if (ex.endsWith("/*") ? m.startsWith(ex.slice(0, -1)) : m === ex) matches.delete(m);
    }
  }
  return [...matches].sort();
}

function normalizePackageManager(repo, version) {
  let changed = 0;
  const visit = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === ".git") continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) visit(p);
      else if (e.name === "package.json") {
        let j;
        try {
          j = JSON.parse(fs.readFileSync(p, "utf8"));
        } catch {
          continue; // malformed fixture package.json
        }
        if (j.packageManager) {
          j.packageManager = `pnpm@${version}`;
          fs.writeFileSync(p, JSON.stringify(j, null, 2) + "\n");
          changed++;
        }
      }
    }
  };
  visit(repo);
  const rootPkg = path.join(repo, "package.json");
  const rj = JSON.parse(fs.readFileSync(rootPkg, "utf8"));
  if (!rj.packageManager) {
    rj.packageManager = `pnpm@${version}`;
    fs.writeFileSync(rootPkg, JSON.stringify(rj, null, 2) + "\n");
    changed++;
  }
  return changed;
}

// Add a trivial cached `__bench` task to every workspace package and turbo.json.
function injectBenchTask(repo) {
  const dirs = workspaceDirs(repo);
  for (const d of dirs) {
    const p = path.join(repo, d, "package.json");
    const j = JSON.parse(fs.readFileSync(p, "utf8"));
    j.scripts = j.scripts || {};
    j.scripts.__bench = "true";
    fs.writeFileSync(p, JSON.stringify(j, null, 2) + "\n");
  }
  const turboPath = path.join(repo, "turbo.json");
  const raw = fs.readFileSync(turboPath, "utf8");
  const next = raw.replace(/"tasks"\s*:\s*\{/, (m) => `${m}\n    "__bench": { "cache": true },`);
  if (next === raw) throw new Error(`could not add __bench to ${turboPath}`);
  fs.writeFileSync(turboPath, next);
  if (dirs.length) {
    fs.writeFileSync(path.join(repo, dirs[0], "__bench_input.txt"), "0\n");
  }
  return { dirs, inputFile: dirs.length ? path.posix.join(dirs[0], "__bench_input.txt") : null };
}

// Repo-specific normalization needed to run both tools offline.
function prepareRepo(name, repo, pnpmVer) {
  const notes = [];
  if (name === "turborepo") {
    // Upstream turbo.json uses managed setup (turbo.lock -> cargo metadata)
    // and `tasks.*.command`, which systo rejects; nested package turbo.json
    // also use it. Reduce the copy to a plain build graph for hashing.
    fs.writeFileSync(
      path.join(repo, "turbo.json"),
      JSON.stringify({ tasks: { build: { dependsOn: ["^build"] }, __bench: { cache: true } } }, null, 2) + "\n",
    );
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === "node_modules" || e.name === ".git") continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name === "turbo.json" && dir !== repo) fs.rmSync(p);
      }
    };
    walk(repo);
    fs.rmSync(path.join(repo, "turbo.lock"), { force: true });
    notes.push("root turbo.json reduced to build+__bench; nested package turbo.json and turbo.lock removed (managed setup invokes cargo, `command` key unsupported)");
  }
  const yamlPath = path.join(repo, "pnpm-workspace.yaml");
  if (!fs.existsSync(yamlPath)) {
    const rj = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8"));
    const ws = Array.isArray(rj.workspaces) ? rj.workspaces : rj.workspaces?.packages;
    if (ws?.length) {
      fs.writeFileSync(yamlPath, `packages:\n${ws.map((p) => `  - '${p}'`).join("\n")}\n`);
      notes.push("added pnpm-workspace.yaml from package.json workspaces so both tools use pnpm in the copy");
    }
  }
  const changed = normalizePackageManager(repo, pnpmVer);
  if (changed) notes.push(`packageManager normalized to pnpm@${pnpmVer} in ${changed} package.json files (no corepack/network)`);
  return notes;
}

function hyperfine(name, bin, cwd, commandArgs, { runs, warmup, prepare } = {}) {
  const jsonPath = path.join(OUT, `${name}.json`);
  fs.rmSync(jsonPath, { force: true });
  const hf = [
    "--style", "basic",
    "-S",
    "--warmup", String(warmup ?? 1),
    "--runs", String(runs ?? RUNS),
    "--export-json", jsonPath,
  ];
  if (prepare) hf.push("--prepare", prepare);
  hf.push(`${bin} ${commandArgs} > /dev/null 2>&1`);
  const r = spawnSync("hyperfine", hf, { cwd, encoding: "utf8", env: { ...process.env } });
  if (r.status !== 0) throw new Error(`hyperfine failed for ${name}\n${r.stderr || ""}${r.stdout || ""}`);
  const j = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  const s = j.results[0].summary.time_wall_clock;
  return { mean: s.mean, stddev: s.stddev, min: s.min, max: s.max };
}

// Peak memory in bytes using macOS /usr/bin/time -l (peak memory footprint).
function peakMemory(bin, args, cwd) {
  const r = spawnSync("/usr/bin/time", ["-l", "nice", "-n", "19", bin, ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "ignore", "pipe"],
  });
  if (r.status !== 0) throw new Error(`peakMemory failed: ${r.stderr.slice(-500)}`);
  const m = r.stderr.match(/(\d+)\s+peak memory footprint/);
  if (!m) throw new Error(`no peak memory footprint in time output: ${r.stderr.slice(-300)}`);
  return Number(m[1]);
}

function dirSizeKB(dir) {
  const out = run("du", ["-sk", dir]);
  return Number(out.split(/\s+/)[0]);
}
function fileSizeKB(file) {
  return Math.ceil(fs.statSync(file).size / 1024);
}

log("bench: collecting versions");
const versions = {
  systo: run(SYSTO, ["--version"]).trim(),
  turbo: run(TURBO, ["--version"]).trim(),
  blood: run("blood", ["--version"]).trim(),
  node: process.version,
  pnpm: pnpmVersion(),
  hyperfine: run("hyperfine", ["--version"]).trim(),
  commit: run("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT }).trim(),
};
const machine = {
  cpu: run("sysctl", ["-n", "machdep.cpu.brand_string"]).trim(),
  memGB: Math.round(Number(run("sysctl", ["-n", "hw.memsize"]).trim()) / 1024 ** 3),
  os: `${run("sw_vers", ["-productName"]).trim()} ${run("sw_vers", ["-productVersion"]).trim()} (${run("uname", ["-r"]).trim()})`,
};

fs.mkdirSync(OUT, { recursive: true });
const results = {};
const repoNotes = {};

for (const name of REPOS) {
  const candidates = [
    path.join(DATA, name, "repo"),
    path.join(DATA, "big", name),
    path.join(DATA, "big2", name),
    path.join(DATA, name),
  ];
  const src = candidates.find((p) => fs.existsSync(p)) ?? candidates[1];
  if (!fs.existsSync(src)) {
    log(`bench: skipping ${name} (missing ${src})`);
    continue;
  }
  log(`bench: === ${name} ===`);
  const dst = path.join(WORK, name);
  copyRepo(src, dst);
  const notes = prepareRepo(name, dst, versions.pnpm);
  repoNotes[name] = notes;
  const r = { notes };

  // hashing / graph dry run on the real configured `build` task
  for (const [runner, bin] of [["systo", SYSTO], ["turbo", TURBO]]) {
    r[`dry_${runner}`] = hyperfine(
      `${name}-dry-${runner}`, bin, dst, "run build --dry=json", { runs: RUNS, warmup: 1 },
    );
    r[`dry_mem_${runner}`] = peakMemory(bin, ["run", "build", "--dry=json"], dst);
  }

  const { dirs, inputFile } = injectBenchTask(dst);
  if (!dirs.length) {
    r.skippedRun = "no workspace packages are present in this checkout";
    notes.push("execution benchmarks skipped: no workspace packages in this sparse checkout");
    results[name] = r;
    continue;
  }
  r.packages = dirs.length;
  log(`bench:   ${dirs.length} workspace packages, __bench -> true`);

  for (const [runner, bin] of [["systo", SYSTO], ["turbo", TURBO]]) {
    const cacheDir = runner === "systo" ? ".systo" : ".turbo";
    // prime cache once, verify a hit run succeeds
    fs.rmSync(path.join(dst, cacheDir), { recursive: true, force: true });
    run(bin, ["run", "__bench", "--output-logs=none"], { cwd: dst });

    r[`cached_${runner}`] = hyperfine(
      `${name}-cached-${runner}`, bin, dst, "run __bench --output-logs=none",
      { runs: RUNS, warmup: 1 },
    );
    r[`cached_mem_${runner}`] = peakMemory(bin, ["run", "__bench", "--output-logs=none"], dst);

    // one-file change: append to an input file in one package before each run
    r[`changed_${runner}`] = hyperfine(
      `${name}-changed-${runner}`, bin, dst, "run __bench --output-logs=none",
      { runs: RUNS, warmup: 0, prepare: `echo x >> '${inputFile}'` },
    );

    // cold run: empty that runner's cache and both caches (prepare clears both)
    r[`cold_${runner}`] = hyperfine(
      `${name}-cold-${runner}`, bin, dst, "run __bench --output-logs=none",
      { runs: COLD_RUNS, warmup: 0, prepare: "rm -rf .systo .turbo" },
    );
  }
  results[name] = r;
}

// Binary and install size.
log("bench: sizes");
const installPrefix = path.join(WORK, "install-prefix");
fs.rmSync(installPrefix, { recursive: true, force: true });
const releaseDir = path.join(WORK, "release");
fs.rmSync(releaseDir, { recursive: true, force: true });
fs.mkdirSync(releaseDir, { recursive: true });
fs.copyFileSync(SYSTO, path.join(releaseDir, "systo-macos-arm64"));
fs.chmodSync(path.join(releaseDir, "systo-macos-arm64"), 0o755);
const sha = run("shasum", ["-a", "256", path.join(releaseDir, "systo-macos-arm64")]).split(/\s+/)[0];
fs.writeFileSync(path.join(releaseDir, "SHA256SUMS"), `${sha}  systo-macos-arm64\n`);
run("sh", [path.join(ROOT, "install.sh"), "--prefix", installPrefix], {
  env: { ...process.env, SYSTO_INSTALL_BASE_URL: "file://" + releaseDir },
});
const sizes = {
  systoBinaryKB: fileSizeKB(SYSTO),
  turboNativeBinaryKB: fileSizeKB(TURBO),
  systoInstallKB: dirSizeKB(installPrefix),
  turboInstallKB: dirSizeKB(path.join(ROOT, "parity", "node_modules", ".pnpm", "turbo@2.11.17")) +
    dirSizeKB(path.join(ROOT, "parity", "node_modules", ".pnpm", "@turbo+darwin-arm64@2.11.17")),
  installShBytes: fs.statSync(path.join(ROOT, "install.sh")).size,
  turboWrapperBytes: fs.statSync(path.join(ROOT, "parity", "node_modules", ".bin", "turbo")).size,
};

// Render RESULTS.md
const ms = (s) => (s * 1000).toFixed(s * 1000 >= 100 ? 0 : 1);
const mib = (b) => (b / 1024 / 1024).toFixed(1);
const ratio = (a, b) => (b / a);
const fmtRatio = (a, b) => {
  const x = ratio(a, b);
  if (x >= 1) return `${x.toFixed(2)}x faster`;
  return `${(1 / x).toFixed(2)}x slower`;
};

let md = `# systo benchmark results

Generated by \`sh bench/run.sh\` on ${new Date().toISOString().slice(0, 10)}.

## Versions and machine

| | |
|---|---|
| systo | ${versions.systo} (commit ${versions.commit}) |
| Turborepo | ${versions.turbo} |
| Blood | ${versions.blood} |
| Node | ${versions.node} |
| pnpm | ${versions.pnpm} |
| hyperfine | ${versions.hyperfine} |
| Machine | ${machine.cpu}, ${machine.memGB} GB RAM, ${machine.os} |

Benchmarks invoke the native Turbo platform binary directly
(\`@turbo/darwin-arm64/bin/turbo\` from the pinned 2.11.17 install), not the
\`turbo\` npm Node wrapper, so Node startup is excluded from both time and
memory. All builds and timed runs use \`nice -n 19\`, one at a time. Times are
hyperfine mean ± stddev over ${RUNS} runs (${COLD_RUNS} cold runs); lower is better.
Speedup compares systo to Turbo on the same repo and metric; rows where systo is
slower are kept and marked as losses.

## Method

Public monorepos are cloned read-only into one local data directory
(default under \`~/Downloads\`, override with \`SYSTO_BENCH_DATA\`); the script
copies each into \`bench/.work\` and never edits the originals.
Both tools run in the same copy with the same normalization:

* \`packageManager\` fields are set to the installed pnpm (${versions.pnpm}) so
  neither tool needs corepack or network access.
* A trivial cached task \`__bench\` (\`"true"\`) is added to every workspace
  package and root \`turbo.json\` so cached and one-file-change runs measure
  runner overhead and cache replay, not missing npm dependencies. \`true\` is
  invoked through the package manager exactly as a real script would be.
* \`dry\` is \`run build --dry=json\` on the repository's real \`turbo.json\` and
  measures config parsing, workspace discovery, task graph and input hashing
  (no tasks execute).
* \`cold\` clears both cache directories before each run and runs \`__bench\`
  with every task missing.
* \`cached\` runs \`__bench\` with every task cached.
* \`one-file change\` appends one line to one input file before each run; one
  package misses, all others hit.
* Peak memory is the maximum RSS reported by \`/usr/bin/time -l\` ("peak memory
  footprint") for one run.
`;

md += `\nRepository notes:\n\n`;
for (const [name, r] of Object.entries(results)) {
  if (r.skippedRun) md += `* **${name}**: ${r.skippedRun}.\n`;
  for (const n of r.notes) md += `* **${name}**: ${n}.\n`;
}

md += `\n## Timings (ms)\n`;
for (const [name, r] of Object.entries(results)) {
  md += `\n### ${name}${r.packages ? ` (${r.packages} packages)` : ""}\n\n`;
  if (r.skippedRun) {
    md += `Execution metrics skipped: ${r.skippedRun}.\n\n`;
  }
  const rows = [];
  const row = (label, key, note = "") => {
    const c = r[`${key}_systo`];
    const t = r[`${key}_turbo`];
    if (!c || !t) return;
    const winner = c.mean <= t.mean ? "" : " (loss)";
    rows.push(`| ${label}${note} | ${ms(c.mean)} ± ${ms(c.stddev)} | ${ms(t.mean)} ± ${ms(t.stddev)} | ${fmtRatio(c.mean, t.mean)}${winner} |`);
  };
  row("hashing / graph (dry run)", "dry");
  row("cold run", "cold");
  row("fully cached run", "cached");
  row("one-file change", "changed");
  md += `| Metric | systo | turbo ${versions.turbo} | systo vs turbo |\n|---|---|---|---|\n${rows.join("\n")}\n`;
}

md += `\n## Peak memory (MiB)\n`;
for (const [name, r] of Object.entries(results)) {
  const parts = [];
  if (r.dry_mem_systo && r.dry_mem_turbo) {
    parts.push(`dry run: systo ${mib(r.dry_mem_systo)} vs turbo ${mib(r.dry_mem_turbo)}`);
  }
  if (r.cached_mem_systo && r.cached_mem_turbo) {
    parts.push(`cached run: systo ${mib(r.cached_mem_systo)} vs turbo ${mib(r.cached_mem_turbo)}`);
  }
  if (parts.length) md += `* **${name}**: ${parts.join("; ")}.\n`;
}

md += `\n## Binary and install size (KiB, disk usage)\n\n`;
md += `| | systo | turbo |\n|---|---|---|\n`;
md += `| Executable | ${sizes.systoBinaryKB} | ${sizes.turboNativeBinaryKB} (native binary; ${sizes.turboWrapperBytes} B node wrapper) |\n`;
md += `| Install tree | ${sizes.systoInstallKB} (install.sh bin only) | ${sizes.turboInstallKB} (turbo + platform npm packages) |\n`;
md += `| Installer / wrapper | ${sizes.installShBytes} B install.sh | ${sizes.turboWrapperBytes} B .bin/turbo |\n`;

md += `
## Notes and limits

* \`next.js\` in the test data is a sparse checkout with 4 files, so only the
  dry-run numbers are meaningful; it is kept for completeness.
* The synthetic \`__bench\` task measures the runner itself. Real builds also
  spend time in the scripts, which both tools invoke through the package
  manager.
* These are single-machine results; use \`sh bench/run.sh\` to reproduce on
  your machine.
`;

fs.writeFileSync(path.join(ROOT, "bench", "RESULTS.md"), md);

// Print a compact summary.
for (const [name, r] of Object.entries(results)) {
  const line = [];
  for (const [label, key] of [["dry", "dry"], ["cold", "cold"], ["cached", "cached"], ["change", "changed"]]) {
    const c = r[`${key}_systo`], t = r[`${key}_turbo`];
    if (c && t) line.push(`${label} ${ms(c.mean)}/${ms(t.mean)}ms`);
  }
  log(`bench: ${name}: ${line.join(" ") || "skipped"} (systo/turbo)`);
}
log("bench: wrote bench/RESULTS.md");

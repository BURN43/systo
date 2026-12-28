import type { ScenarioResult, StepResult, TaskResult } from "./types.ts";

/** Which parts of a result are compared. All by default. */
export type CompareFields = {
  inputs: boolean; // per-task input file lists
  artifacts: boolean; // git-ignored files after each run
};

function setDiff(a: string[], b: string[]): { onlyA: string[]; onlyB: string[] } {
  const sa = new Set(a);
  const sb = new Set(b);
  return { onlyA: a.filter((x) => !sb.has(x)), onlyB: b.filter((x) => !sa.has(x)) };
}

function listDiff(out: string[], indent: string, what: string, a: string[], b: string[], la: string, lb: string) {
  const { onlyA, onlyB } = setDiff(a, b);
  if (!onlyA.length && !onlyB.length) return;
  out.push(`${indent}${what}:`);
  for (const x of onlyA) out.push(`${indent}  - ${x}   (only ${la})`);
  for (const x of onlyB) out.push(`${indent}  + ${x}   (only ${lb})`);
}

function taskDiff(out: string[], id: string, a: TaskResult, b: TaskResult, la: string, lb: string, f: CompareFields) {
  const lines: string[] = [];
  if (a.cache !== b.cache) lines.push(`    cache: ${la}=${a.cache}  ${lb}=${b.cache}`);
  if (a.failed !== b.failed) lines.push(`    failed: ${la}=${a.failed}  ${lb}=${b.failed}`);
  listDiff(lines, "    ", "dependencies", a.dependencies, b.dependencies, la, lb);
  if (f.inputs) {
    if (a.inputs === null || b.inputs === null) {
      if (a.inputs !== b.inputs) lines.push(`    inputs: not reported by ${a.inputs === null ? la : lb}`);
    } else {
      listDiff(lines, "    ", "inputs", a.inputs, b.inputs, la, lb);
    }
  }
  if (lines.length) out.push(`  task ${id}:`, ...lines);
}

function describeStep(s: StepResult): string {
  switch (s.kind) {
    case "run":
    case "dry":
      return `${s.kind} ${s.args.join(" ")}`;
    case "read":
      return `read ${s.path}`;
    case "edit":
      return s.description;
  }
}

function stepDiff(a: StepResult, b: StepResult, la: string, lb: string, f: CompareFields): string[] {
  const out: string[] = [];
  if (a.kind !== b.kind || describeStep(a) !== describeStep(b)) {
    return [`  steps differ: ${la}="${describeStep(a)}" ${lb}="${describeStep(b)}"`];
  }
  if ((a.kind === "run" || a.kind === "dry") && (b.kind === "run" || b.kind === "dry")) {
    if (a.exitCode !== b.exitCode) out.push(`  exit code: ${la}=${a.exitCode}  ${lb}=${b.exitCode}`);
    listDiff(out, "  ", "tasks", Object.keys(a.tasks), Object.keys(b.tasks), la, lb);
    for (const id of Object.keys(a.tasks)) {
      if (b.tasks[id]) taskDiff(out, id, a.tasks[id], b.tasks[id], la, lb, f);
    }
  }
  if (a.kind === "run" && b.kind === "run") {
    listDiff(out, "  ", "executed scripts", a.executed, b.executed, la, lb);
    if (f.artifacts) {
      const lines: string[] = [];
      const keys = [...new Set([...Object.keys(a.artifacts), ...Object.keys(b.artifacts)])].sort();
      for (const k of keys) {
        const x = a.artifacts[k];
        const y = b.artifacts[k];
        if (x !== y) lines.push(`    ${k}: ${la}=${x ?? "<missing>"}  ${lb}=${y ?? "<missing>"}`);
      }
      if (lines.length) out.push("  artifacts:", ...lines);
    }
  }
  if (a.kind === "read" && b.kind === "read" && a.content !== b.content) {
    out.push(`  content of ${a.path}:`);
    out.push(`    ${la}: ${JSON.stringify(a.content)}`);
    out.push(`    ${lb}: ${JSON.stringify(b.content)}`);
  }
  return out;
}

/** Readable differences between two results of the same scenario; empty when equal. */
export function diffResults(a: ScenarioResult, b: ScenarioResult, la: string, lb: string, f: CompareFields): string[] {
  const out: string[] = [];
  const n = Math.max(a.steps.length, b.steps.length);
  for (let i = 0; i < n; i++) {
    const sa = a.steps[i];
    const sb = b.steps[i];
    if (!sa || !sb) {
      out.push(`step ${i + 1}: only in ${sa ? la : lb}`);
      continue;
    }
    const d = stepDiff(sa, sb, la, lb, f);
    if (d.length) out.push(`step ${i + 1} (${describeStep(sa)}):`, ...d);
  }
  return out;
}

/** One line per run/dry step: `run build  -> lib-core#build:miss web#build:hit`. */
export function summarize(r: ScenarioResult): string[] {
  const lines: string[] = [];
  for (const s of r.steps) {
    if (s.kind === "run" || s.kind === "dry") {
      const tasks = Object.entries(s.tasks).map(([id, t]) => `${id}:${t.cache}${t.failed ? "(failed)" : ""}`).join(" ");
      const exit = s.exitCode === 0 ? "" : ` [exit ${s.exitCode}]`;
      lines.push(`  ${String(s.step).padStart(2)} ${describeStep(s)}${exit}\n       ${tasks || "(no tasks)"}`);
    } else if (s.kind === "read") {
      lines.push(`  ${String(s.step).padStart(2)} read ${s.path}: ${JSON.stringify(s.content)}`);
    } else {
      lines.push(`  ${String(s.step).padStart(2)} ${s.description}`);
    }
  }
  return lines;
}

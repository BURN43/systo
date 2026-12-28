import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { Scenario, Step } from "./types.ts";

const STEP_KEYS = ["run", "dry", "write", "append", "copy", "delete", "setEnv", "unsetEnv", "read"];

function fail(file: string, msg: string): never {
  throw new Error(`${file}: ${msg}`);
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}

function isStringRecord(v: unknown): v is Record<string, string> {
  return typeof v === "object" && v !== null && !Array.isArray(v) &&
    Object.values(v).every((x) => typeof x === "string");
}

/** A repo-relative path must stay inside the repo. */
function checkPath(file: string, p: unknown, where: string): void {
  if (typeof p !== "string" || p === "" || p.startsWith("/") || p.split("/").includes("..")) {
    fail(file, `${where}: path must be a relative path inside the repo, got ${JSON.stringify(p)}`);
  }
}

function validateStep(file: string, i: number, s: any): Step {
  const where = `steps[${i}]`;
  if (typeof s !== "object" || s === null) fail(file, `${where} must be an object`);
  const keys = Object.keys(s).filter((k) => k !== "note");
  const kinds = keys.filter((k) => STEP_KEYS.includes(k));
  if (kinds.length !== 1) fail(file, `${where} needs exactly one of ${STEP_KEYS.join(", ")}`);
  const kind = kinds[0];
  const allowed: Record<string, string[]> = {
    run: ["run"], dry: ["dry"], write: ["write", "content"], append: ["append", "content"],
    copy: ["copy", "to"], delete: ["delete"], setEnv: ["setEnv"], unsetEnv: ["unsetEnv"], read: ["read"],
  };
  for (const k of keys) if (!allowed[kind].includes(k)) fail(file, `${where}: unexpected key "${k}" in a ${kind} step`);
  switch (kind) {
    case "run":
    case "dry":
      if (!isStringArray(s[kind]) || s[kind].length === 0) fail(file, `${where}.${kind} must be a non-empty string array`);
      for (const a of s[kind]) {
        if (/^--(dry|summarize|cache-dir|graph)/.test(a)) fail(file, `${where}: "${a}" is set by the harness`);
      }
      break;
    case "write":
    case "append":
      checkPath(file, s[kind], where);
      if (typeof s.content !== "string") fail(file, `${where}.content must be a string`);
      break;
    case "copy":
      checkPath(file, s.copy, where);
      checkPath(file, s.to, where);
      break;
    case "delete":
    case "read":
      checkPath(file, s[kind], where);
      break;
    case "setEnv":
      if (!isStringRecord(s.setEnv)) fail(file, `${where}.setEnv must map names to strings`);
      break;
    case "unsetEnv":
      if (!isStringArray(s.unsetEnv)) fail(file, `${where}.unsetEnv must be a string array`);
      break;
  }
  return s as Step;
}

export function loadScenario(scenariosDir: string, fixturesDir: string, name: string): Scenario {
  const file = join(scenariosDir, `${name}.json`);
  if (!existsSync(file)) throw new Error(`no scenario named "${name}" (${file})`);
  let raw: any;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    fail(file, `invalid JSON: ${(e as Error).message}`);
  }
  for (const k of Object.keys(raw)) {
    if (!["$comment", "description", "fixture", "env", "steps"].includes(k)) fail(file, `unexpected key "${k}"`);
  }
  if (typeof raw.description !== "string") fail(file, "description must be a string");
  if (typeof raw.fixture !== "string" || !existsSync(join(fixturesDir, raw.fixture))) {
    fail(file, `fixture "${raw.fixture}" not found in ${fixturesDir}`);
  }
  if (raw.env !== undefined && !isStringRecord(raw.env)) fail(file, "env must map names to strings");
  if (!Array.isArray(raw.steps) || raw.steps.length === 0) fail(file, "steps must be a non-empty array");
  const steps = raw.steps.map((s: unknown, i: number) => validateStep(file, i, s));
  if (!steps.some((s: Step) => "run" in s || "dry" in s)) fail(file, "a scenario needs at least one run or dry step");
  return { name, description: raw.description, fixture: raw.fixture, env: raw.env, steps };
}

export function listScenarios(scenariosDir: string): string[] {
  return readdirSync(scenariosDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -".json".length))
    .sort();
}

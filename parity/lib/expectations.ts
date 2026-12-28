// The expected-failures list (parity/expected-failures.json): scenarios systo
// is known to fail while it is incomplete. A run with --expected-failures
// passes only if exactly the listed scenarios fail, so a newly failing
// scenario and a newly passing one both break CI. The list may only shrink.

export interface ExpectedFailures {
  /** scenario name -> why it still fails */
  failing: Map<string, string>;
  /** throws if the list names a scenario that does not exist */
  assertKnown(scenarios: string[]): void;
}

export function parseExpectedFailures(text: string, file: string): ExpectedFailures {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    throw new Error(`${file}: ${(e as Error).message}`);
  }
  const raw = (doc as { failing?: unknown } | null)?.failing;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`${file}: "failing" must be an object of scenario -> reason`);
  }
  const failing = new Map<string, string>();
  for (const [name, reason] of Object.entries(raw)) {
    if (typeof reason !== "string" || reason.trim() === "") throw new Error(`${file}: ${name}: needs a reason`);
    failing.set(name, reason);
  }
  return {
    failing,
    assertKnown(scenarios) {
      const unknown = [...failing.keys()].filter((n) => !scenarios.includes(n));
      if (unknown.length) throw new Error(`${file}: ${unknown.map((n) => `${n} is not a scenario`).join(", ")}`);
    },
  };
}

/** Problems with this run's outcome, given which scenarios ran and which of them failed. */
export function checkExpectations(exp: ExpectedFailures, ran: string[], failed: string[]): string[] {
  const out: string[] = [];
  const bad = new Set(failed);
  for (const name of ran) {
    const listed = exp.failing.has(name);
    if (bad.has(name) && !listed) out.push(`${name} failed but is not in the expected-failures list`);
    if (!bad.has(name) && listed) out.push(`${name} now passes: remove it from the expected-failures list`);
  }
  return out;
}

/**
 * The list may only shrink: compared with the base branch's list, it may drop
 * entries and may list scenarios that did not exist in the base, but must not
 * add a scenario that existed there and was expected to pass.
 */
export function checkShrink(base: ExpectedFailures, head: ExpectedFailures, baseScenarios: string[]): string[] {
  return [...head.failing.keys()]
    .filter((n) => !base.failing.has(n) && baseScenarios.includes(n))
    .map((n) => `${n} was added to the expected-failures list but existed before: the list may only shrink`);
}

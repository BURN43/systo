// Unit tests for the expected-failures list. Run: node --test parity/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkExpectations, checkShrink, parseExpectedFailures } from "../lib/expectations.ts";

const list = (failing: Record<string, string>) => parseExpectedFailures(JSON.stringify({ failing }), "x.json");

test("a listed scenario that fails and an unlisted one that passes are fine", () => {
  const exp = list({ "chain-cold": "no cache yet" });
  assert.deepEqual(checkExpectations(exp, ["chain-cold", "filter"], ["chain-cold"]), []);
});

test("an unlisted scenario that fails is an error", () => {
  const exp = list({});
  assert.deepEqual(checkExpectations(exp, ["filter"], ["filter"]), [
    "filter failed but is not in the expected-failures list",
  ]);
});

test("a listed scenario that passes is an error, so the list gets shrunk", () => {
  const exp = list({ filter: "no --filter yet" });
  assert.deepEqual(checkExpectations(exp, ["filter"], []), [
    "filter now passes: remove it from the expected-failures list",
  ]);
});

test("listed scenarios that were not run are not judged", () => {
  const exp = list({ filter: "no --filter yet" });
  assert.deepEqual(checkExpectations(exp, ["chain-cold"], []), []);
});

test("the list must name existing scenarios and give a reason", () => {
  assert.throws(() => list({ filter: "" }), /filter: needs a reason/);
  assert.throws(() => parseExpectedFailures("{\"failing\": []}", "x.json"), /x.json: "failing" must be an object/);
  assert.throws(() => parseExpectedFailures("{", "x.json"), /x.json/);
});

test("unknown scenario names are reported", () => {
  const exp = list({ "gone-away": "renamed" });
  assert.throws(() => exp.assertKnown(["chain-cold"]), /gone-away is not a scenario/);
});

test("the list may shrink, and may list scenarios that are new", () => {
  const base = list({ a: "r", b: "r" });
  assert.deepEqual(checkShrink(base, list({ a: "r" }), ["a", "b"]), []);
  assert.deepEqual(checkShrink(base, list({ a: "r", c: "new scenario" }), ["a", "b"]), []);
});

test("listing a scenario that existed before and was not listed is an error", () => {
  const base = list({ a: "r" });
  assert.deepEqual(checkShrink(base, list({ a: "r", b: "broke it" }), ["a", "b"]), [
    "b was added to the expected-failures list but existed before: the list may only shrink",
  ]);
});

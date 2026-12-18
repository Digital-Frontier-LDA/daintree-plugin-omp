// Close-gate tests. Run with:
//   node --test test/close-gate.test.mjs   (on heavy, never on the Mac)
//
// The close rule is behaviour, encoded in the skill (skills/operating-omp.md),
// not a manifest field — there is no close code to unit-test. Standard §4/§5
// therefore require the skill's close rule to match PR #8 / standard §4, with
// "one test per close-gate refusal": the pane is closed ONLY when both conjuncts
// hold, and every refusal condition routes to the person. These tests assert the
// skill encodes each gate element, so a weakened close rule (e.g. dropping
// "owned:true" or "closeOwned") fails the suite offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const skill = readFileSync(new URL("../skills/operating-omp.md", import.meta.url), "utf8");

// The close rule must be present and scoped to OMP panes.
test("the close rule is present", () => {
  assert.ok(/^##\s+Close rule/m.test(skill), "skill must have a Close rule section");
});

// The gate is conjunctive: "only when both".
test("closing requires BOTH conjuncts (own launch AND finished)", () => {
  const rule = skill.slice(skill.indexOf("## Close rule"));
  assert.ok(/only when both/i.test(rule), "gate must be 'only when both'");
  assert.ok(/own launch/i.test(rule), "conjunct 1: own launch");
  assert.ok(/finished/i.test(rule), "conjunct 2: finished");
});

// One test per close-gate refusal: each of these, if not held, REFUSES the close.
const refusals = [
  // Conjunct 1 — own launch:
  { name: "the exact terminalId is required", re: /terminalId/ },
  { name: "the incarnation is required", re: /incarnation/ },
  { name: "the pane must be in terminal.list({owned:true})", re: /terminal\.list\(\{owned:\s*true\}\)/ },
  { name: "the close must go through terminal.closeOwned", re: /terminal\.closeOwned/ },
  // Conjunct 2 — finished:
  { name: "the done handback token must match the latest send", re: /done.*handback token matches/i },
  { name: "nothing may be pending", re: /nothing is pending/i },
];
for (const r of refusals) {
  test(`close-gate refusal: ${r.name}`, () => {
    assert.ok(r.re.test(skill), `the close rule must state: ${r.name}`);
  });
}

// The catch-all: anything that fails either conjunct goes to the person, never auto-closed.
test("close-gate refusal: anything else goes to the person", () => {
  assert.ok(/anything else goes to the person/i.test(skill), "failed gate must route to the person");
});

// PR #8 corollary: the rule never authorises closing by a non-owned pane or a stale done token.
test("close-gate refuses a non-owned pane and a mismatched done token", () => {
  const rule = skill.slice(skill.indexOf("## Close rule"));
  // "owned:true" scopes ownership; "closeOwned" is the only close channel.
  assert.ok(rule.includes("owned:true"));
  assert.ok(rule.includes("closeOwned"));
  // The done token is compared to the LATEST send (a stale token must not pass).
  assert.ok(/latest send/i.test(rule));
});

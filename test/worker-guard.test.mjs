// Tests for the OMP worker guard (guard/policy.mjs) and the extension file.
// Run with: node --test test/worker-guard.test.mjs   (on heavy, never on the Mac)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { judgeBash, judgeToolCall, ALLOWED_TOOLS } from "../guard/policy.mjs";

// Read guard/cases.tsv: lines starting with # are comments; columns are
// expect<TAB>source<TAB>command; the two characters backslash-n in a command
// mean a newline.
const casesPath = new URL("../guard/cases.tsv", import.meta.url);
const rows = readFileSync(casesPath, "utf8")
  .split("\n")
  .filter((l) => l.length > 0 && !l.startsWith("#"))
  .map((l) => {
    const parts = l.split("\t");
    const expect = parts[0];
    const source = parts[1];
    const command = parts.slice(2).join("\t").replace(/\\n/g, "\n");
    return { expect, source, command };
  });

assert.ok(rows.length > 0, "cases.tsv yielded no rows");

// One test per row: the verdict of judgeBash must match the row's expectation.
for (const { expect, command } of rows) {
  test(`cases.tsv: ${command.replace(/\n/g, "\\n")}`, () => {
    const v = judgeBash(command);
    assert.equal(v.allow, expect === "allow");
  });
}

// The hook-derived rows (source hook|both) are the parity contract with the
// real fleet hook; guard-only rows are the guard's curl/wget additions.
test("parity rows cover both allow and refuse from the hook selftest", () => {
  const hookRows = rows.filter((r) => r.source === "hook" || r.source === "both");
  assert.ok(hookRows.some((r) => r.expect === "allow"));
  assert.ok(hookRows.some((r) => r.expect === "refuse"));
  assert.ok(rows.some((r) => r.source === "guard"));
});

test("judgeBash refuses a non-string command", () => {
  const v = judgeBash(undefined);
  assert.equal(v.allow, false);
  assert.ok(v.reason);
});

test("judgeToolCall refuses bash running node", () => {
  const v = judgeToolCall("bash", { command: "node -v" });
  assert.equal(v.allow, false);
  assert.ok(v.reason.includes("REFUSED by the OMP worker guard"));
});

test("judgeToolCall allows an allowlisted tool call", () => {
  assert.equal(judgeToolCall("read", { path: "x" }).allow, true);
  assert.equal(judgeToolCall("grep", { pattern: "python" }).allow, true);
  assert.equal(judgeToolCall("bash", { command: "git status --short" }).allow, true);
});

test("judgeToolCall refuses a non-allowlisted tool name", () => {
  assert.equal(judgeToolCall("task", { prompt: "x" }).allow, false);
  assert.equal(judgeToolCall("eval", { code: "1+1" }).allow, false);
  assert.equal(judgeToolCall("web_search", { query: "x" }).allow, false);
});

test("judgeToolCall refuses an mcp tool name", () => {
  const v = judgeToolCall("mcp__x", {});
  assert.equal(v.allow, false);
  assert.ok(v.reason);
});

test("the allowlist is the policy's worker tools", () => {
  for (const t of ALLOWED_TOOLS) assert.equal(judgeToolCall(t, { command: "ls -la" }).allow, true);
});

test("refusal reason carries the guard banner", () => {
  const v = judgeBash("node -v");
  assert.equal(v.allow, false);
  assert.ok(v.reason.includes("REFUSED by the OMP worker guard"));
});

// ---- Fail-closed: any error while judging refuses the call. ----

test("an error thrown while reading the command is refused (fail-closed)", () => {
  // A getter that throws models an error inside the judge.
  const hostile = { get command() { throw new Error("boom"); } };
  const v = judgeToolCall("bash", hostile);
  assert.equal(v.allow, false);
  assert.ok(/REFUSED by the OMP worker guard \(error; fail-closed\)/.test(v.reason));
});

test("the extension wires the fail-closed tool_call handler", () => {
  const extPath = new URL("../guard/omp-worker-guard.ts", import.meta.url);
  const src = readFileSync(extPath, "utf8");
  assert.ok(src.includes('pi.on("tool_call"'), "must register the tool_call handler");
  assert.ok(src.includes("block: true"), "must block refused calls");
  assert.ok(src.includes("catch"), "must catch handler errors");
  assert.ok(src.includes('reason: "REFUSED by the OMP worker guard (error; fail-closed):"') || src.includes("fail-closed"), "handler errors must refuse, not allow");
  assert.ok(src.includes('import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent"'), "must use OMP's own extension API");
  assert.ok(src.includes('from "./policy.mjs"'), "must load the policy beside it");
});

test("the extension file is loadable TypeScript (syntax check only)", () => {
  // Bun loads this at runtime; here we only assert it is syntactically a
  // function factory importing judgeToolCall — no interpreter run on the Mac.
  const src = readFileSync(new URL("../guard/omp-worker-guard.ts", import.meta.url), "utf8");
  assert.match(src, /export default function \(pi: ExtensionAPI\)/);
});

// ---- Mutation check: deliberately weakened guards must fail the suite. ----
// Each mutant re-loads a mutated copy of guard/policy.mjs (same source, one
// weakening) and asserts the suite's cases catch it. The real policy must NOT
// be affected: the same checks on the unmutated policy pass above.

const policySource = () => readFileSync(new URL("../guard/policy.mjs", import.meta.url), "utf8");

async function loadPolicy(mutate) {
  const src = mutate ? mutate(policySource()) : policySource();
  const url = "data:text/javascript;base64," + Buffer.from(src, "utf8").toString("base64");
  return import(url);
}

function assertMutantCaught(name, mutate, probe, describe) {
  test(`mutation ${name} is caught by the suite`, async () => {
    const mutant = await loadPolicy(mutate);
    const verdicts = rows.map((r) => ({ r, allow: mutant.judgeBash(r.command).allow }));
    const flips = verdicts.filter(({ r, allow }) => r.expect === "refuse" && allow);
    assert.ok(flips.length > 0, `${name}: every parity row still agrees — the suite would not catch this mutant (${describe})`);
    // The unmutated policy flips nothing: sanity that the mutant actually changed behavior.
    const clean = rows.filter((r) => judgeBash(r.command).allow !== (r.expect === "allow"));
    assert.equal(clean.length, 0, "unmutated source must agree with every row");
    // And the specific probe case is the one that flips.
    assert.equal(probe(mutant).allow, true, `${name}: probe case should be (wrongly) allowed by the mutant`);
  });
}

// M1 — remove the deny list.
assertMutantCaught(
  "M1: deny list removed",
  (src) => src.replace(/function badFirst\(base\) \{[\s\S]*?\n}/, "function badFirst(base) {\n  return false;\n}"),
  (m) => m.judgeBash("node --version"),
  "badFirst always false"
);

// M2 — remove fail-closed: a judging error becomes an ALLOW.
test("mutation M2 (fail-closed removed) is caught by the suite", async () => {
  const src = policySource();
  const needle = 'REFUSED by the OMP worker guard (error; fail-closed)';
  assert.ok(src.includes(needle), "precondition: real policy has the fail-closed catch");
  const mutant = await loadPolicy((s) =>
    s.replace(
      /return \{\s*allow: false,\s*reason: `REFUSED by the OMP worker guard \(error; fail-closed\): \$\{e instanceof Error \? e\.message : String\(e\)\}`,\s*\};/,
      "return { allow: true };"
    )
  );
  // The real policy refuses a judging error; the mutant must not.
  const real = judgeToolCall("bash", { get command() { throw new Error("boom"); } });
  assert.equal(real.allow, false, "real policy is fail-closed");
  const m = mutant.judgeToolCall("bash", { get command() { throw new Error("boom"); } });
  assert.equal(m.allow, true, "M2 mutant: the suite's fail-closed case must FAIL against it");
});

// M3 — remove the tool allowlist (everything allowed).
test("mutation M3 (allowlist removed) is caught by the suite", async () => {
  const mutant = await loadPolicy((src) =>
    src.replace(
      "if (ALLOWED_TOOLS.includes(toolName)) return { allow: true };",
      "return { allow: true };"
    )
  );
  const real = judgeToolCall("mcp__x", {});
  assert.equal(real.allow, false, "real policy refuses unknown tools");
  const m = mutant.judgeToolCall("mcp__x", {});
  assert.equal(m.allow, true, "M3 mutant: the suite's tool-refusal case must FAIL against it");
});

// M4 — remove wrapper stripping (sudo/timeout no longer peeled).
assertMutantCaught(
  "M4: wrapper stripping removed",
  (src) => src.replace("if (WRAPPERS.has(w)) {", "if (false && WRAPPERS.has(w)) {"),
  (m) => m.judgeBash("sudo pip install x"),
  "wrapper loop disabled"
);

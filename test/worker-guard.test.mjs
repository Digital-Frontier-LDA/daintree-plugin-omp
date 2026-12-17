// Tests for the OMP worker guard: the policy (guard/policy.mjs) and the
// real extension callback (guard/omp-worker-guard.ts) through a fake OMP
// extension API.
//
// Run with: node --test test/worker-guard.test.mjs
//
// The native import of the .ts extension file (no transpile step, no
// dependency on OMP itself — its only non-policy import is `import type`,
// which the type-stripping loader erases) requires a compatible runtime:
// Node 22.18+ or Node 26. On any other Node the import below fails at load
// time — by design, so the suite cannot pass against an unstripped .ts file.
//
// Pure in-process suite: no shell, no model, no network.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import {
  judgeBash,
  judgeToolCall,
  ALLOWED_TOOLS,
  REASONS,
} from "../guard/policy.mjs";
import guard from "../guard/omp-worker-guard.ts";

const ALL_REASONS = Object.values(REASONS);

// ---- guard/cases.tsv is inert: digest-pinned and count-pinned. ----

const casesBuffer = readFileSync(new URL("../guard/cases.tsv", import.meta.url));
assert.equal(
  createHash("sha256").update(casesBuffer).digest("hex"),
  "7cf088852e618fed5334c91881e80fc70dc6f0a0b5be4bbed456809245880bdc",
  "cases.tsv digest changed: re-derive the expectations before trusting this suite"
);

// Lines starting with # are comments; columns are
// expect<TAB>source<TAB>command; the two characters backslash-n in a command
// mean a newline.
const rows = casesBuffer
  .toString("utf8")
  .split("\n")
  .filter((l) => l.length > 0 && !l.startsWith("#"))
  .map((l) => {
    const parts = l.split("\t");
    const expect = parts[0];
    const source = parts[1];
    const command = parts.slice(2).join("\t").replace(/\\n/g, "\n");
    return { expect, source, command };
  });

assert.equal(rows.length, 58, "cases.tsv row count changed");
assert.equal(rows.filter((r) => r.source === "hook").length, 28);
assert.equal(rows.filter((r) => r.source === "both").length, 23);
assert.equal(rows.filter((r) => r.source === "guard").length, 7);

// One test per row: the verdict of judgeBash must match the row, and a
// refusal must carry exactly the one fixed reason.
for (const { expect, source, command } of rows) {
  test(`cases.tsv (${source}): ${command.replace(/\n/g, "\\n")}`, () => {
    const v = judgeBash(command);
    assert.equal(v.allow, expect === "allow");
    if (expect === "refuse") assert.equal(v.reason, REASONS.execute);
    else assert.equal(v.reason, undefined);
  });
}

test("parity rows cover both verdicts from the hook selftest, plus guard-only rows", () => {
  const hookRows = rows.filter((r) => r.source === "hook" || r.source === "both");
  assert.ok(hookRows.some((r) => r.expect === "allow"));
  assert.ok(hookRows.some((r) => r.expect === "refuse"));
  assert.ok(rows.some((r) => r.source === "guard"));
});

// ---- policy unit behaviour. ----

test("judgeBash refuses non-string commands with the fixed reason", () => {
  for (const bad of [undefined, null, 42, {}, []]) {
    const v = judgeBash(bad);
    assert.equal(v.allow, false);
    assert.equal(v.reason, REASONS.badInput);
  }
});

test("judgeBash allows the empty string at the judge level", () => {
  assert.equal(judgeBash("").allow, true);
  // The strictness lives at the tool level: bash's command must be an own,
  // non-blank string (below).
});

test("judgeToolCall refuses an inherited, blank or non-string bash command", () => {
  const inherited = Object.create({ command: "node -v" }); // own check only
  const bad = [
    {},                       // missing command
    { command: undefined },
    { command: null },
    { command: 42 },
    { command: ["node", "-v"] },
    { command: "" },          // empty
    { command: "   " },       // blank
    inherited,                // inherited from the prototype
  ];
  for (const input of bad) {
    const v = judgeToolCall("bash", input);
    assert.equal(v.allow, false, `bash input ${JSON.stringify(input) ?? "inherited"} must be refused`);
    assert.equal(v.reason, REASONS.badInput);
  }
  // and the inherited case would have been refused by the policy anyway —
  // malformed input is rejected before the verdict could be reached.
  assert.equal(judgeBash("node -v").allow, false);
});

test("judgeToolCall refuses non-primitive tool names (no coercion)", () => {
  for (const name of [["read"], ["bash"], [1, 2], {}, { toolName: "read" }, function f() {}, 42, null, undefined, Symbol("read")]) {
    const v = judgeToolCall(name, {});
    assert.equal(v.allow, false, `name ${String(name)} must be refused`);
    assert.equal(v.reason, REASONS.badInput);
  }
  // The coercion trap, made explicit: String(["read"]) === "read" would
  // allow this; the policy must not coerce.
  assert.equal(String(["read"]), "read");
  assert.equal(judgeToolCall(["read"], {}).allow, false);
});

test("judgeToolCall refuses missing or malformed input for every tool", () => {
  const badInputs = [undefined, null, [], "a string", 42, true, false, function f() {}, Symbol("x")];
  for (const toolName of ALLOWED_TOOLS) {
    for (const input of badInputs) {
      const v = judgeToolCall(toolName, input);
      assert.equal(v.allow, false, `${toolName} with input ${typeof input} must be refused`);
      assert.equal(v.reason, REASONS.badInput);
    }
    // a plain object input is well-formed at the envelope level
    assert.equal(judgeToolCall(toolName, { command: "ls -la" }).allow, true);
  }
});

test("judgeToolCall allows the allowlisted tools", () => {
  for (const t of ALLOWED_TOOLS) {
    assert.equal(judgeToolCall(t, { command: "ls -la" }).allow, true);
  }
});

test("the allowlist and the reasons are frozen", () => {
  assert.ok(Object.isFrozen(ALLOWED_TOOLS));
  assert.deepEqual(ALLOWED_TOOLS, ["bash", "read", "edit", "write", "grep", "find"]);
  assert.ok(Object.isFrozen(REASONS));
});

test("judgeToolCall refuses unknown tools, including mcp tools", () => {
  for (const t of ["task", "eval", "web_search", "mcp__daintree__query"]) {
    const v = judgeToolCall(t, { prompt: "x" });
    assert.equal(v.allow, false);
    assert.equal(v.reason, REASONS.tool);
  }
});

test("judgeToolCall fails closed when judging throws", () => {
  const v = judgeToolCall("bash", { get command() { throw new Error("boom") } });
  assert.equal(v.allow, false);
  assert.equal(v.reason, REASONS.error);
});

test("the refusal reasons are fixed, bounded strings", () => {
  for (const r of ALL_REASONS) {
    assert.equal(typeof r, "string");
    assert.ok(r.startsWith("REFUSED by the OMP worker guard"), r);
    assert.ok(r.length >= 20 && r.length <= 400, `reason must stay bounded, got ${r.length} chars`);
  }
});

// ---- the extension: real callback through a fake OMP extension API. ----

// A fake of the OMP v19.7.0 extension API: it records registration order
// and rejects malformed registrations per the API contract — registerFlag
// takes a bare name (no leading --; cli/args.ts:235 strips the -- prefix)
// and a boolean/string type (extensibility/extensions/types.ts:2406-2414,
// v19.7.0).
function makeFakePi(fail = {}) {
  const calls = [];
  const handlers = new Map();
  const flags = new Map();
  const pi = {
    on(type, handler) {
      if (typeof type !== "string" || typeof handler !== "function") {
        throw new TypeError("on: expected (string, function)");
      }
      calls.push(`on:${type}`);
      if (fail.on) throw new Error("fake on() failure");
      handlers.set(type, handler);
    },
    registerFlag(name, options) {
      if (typeof name !== "string" || name === "" || name.startsWith("--")) {
        throw new TypeError("registerFlag: name must be a non-empty bare name (no leading --)");
      }
      if (!options || (options.type !== "boolean" && options.type !== "string")) {
        throw new TypeError("registerFlag: options.type must be boolean or string");
      }
      calls.push(`registerFlag:${name}`);
      if (fail.registerFlag) throw new Error("fake registerFlag() failure");
      flags.set(name, options);
    },
  };
  return { pi, calls, handlers, flags };
}

function activate() {
  const fake = makeFakePi();
  guard(fake.pi);
  return fake;
}

async function fireToolCall(fake, event) {
  const handler = fake.handlers.get("tool_call");
  assert.equal(typeof handler, "function", "the guard must register a tool_call handler");
  return handler(event);
}

test("registers the tool_call handler first and the boolean df-worker-guard-v1 flag last", () => {
  const fake = activate();
  // Exactly two registrations, in this order: the flag (the load witness)
  // is registered last, only after the handler registration succeeded.
  assert.deepEqual(fake.calls, ["on:tool_call", "registerFlag:df-worker-guard-v1"]);
  assert.equal(fake.handlers.size, 1);
  assert.equal(fake.flags.size, 1);
  const flag = fake.flags.get("df-worker-guard-v1");
  assert.ok(flag, "the launcher-required flag must be registered");
  assert.equal(flag.type, "boolean");
});

test("a throwing tool_call registration propagates and registers no flag", () => {
  const fake = makeFakePi({ on: true });
  // The factory throwing is the fail-closed contract: the trusted load
  // records the error and omp aborts (main.ts:590-594, v19.7.0); and even
  // if it did not, the missing registration would leave the flag absent.
  assert.throws(() => guard(fake.pi), /fake on\(\) failure/);
  assert.deepEqual(fake.calls, ["on:tool_call"]);
  assert.equal(fake.handlers.size, 0);
  assert.equal(fake.flags.size, 0);
});

test("a throwing registerFlag propagates and leaves the flag unregistered", () => {
  const fake = makeFakePi({ registerFlag: true });
  assert.throws(() => guard(fake.pi), /fake registerFlag\(\) failure/);
  assert.equal(fake.handlers.size, 1);
  assert.equal(fake.flags.size, 0);
});

test("the real tool_call callback blocks refused commands with the fixed reason", async () => {
  const fake = activate();
  for (const command of ["node -v", "python3 -c 1", "curl https://example.com", "env A=1 wget http://x"]) {
    const v = await fireToolCall(fake, { type: "tool_call", toolName: "bash", input: { command } });
    assert.equal(v.block, true);
    assert.equal(v.reason, REASONS.execute);
  }
});

test("the real tool_call callback allows permitted calls", async () => {
  const fake = activate();
  assert.equal(
    await fireToolCall(fake, { type: "tool_call", toolName: "bash", input: { command: "ls -la" } }),
    undefined
  );
  for (const toolName of ALLOWED_TOOLS) {
    assert.equal(
      await fireToolCall(fake, { type: "tool_call", toolName, input: { command: "ls -la" } }),
      undefined
    );
  }
});

test("the real tool_call callback refuses unknown tools, including mcp tools", async () => {
  const fake = activate();
  for (const toolName of ["task", "eval", "web_search", "mcp__daintree__query"]) {
    const v = await fireToolCall(fake, { type: "tool_call", toolName, input: { prompt: "x" } });
    assert.equal(v.block, true);
    assert.equal(v.reason, REASONS.tool);
  }
});

test("the real tool_call callback rejects malformed or absent input (fail-closed)", async () => {
  const fake = activate();
  const refuse = async (label, event, expected) => {
    const v = await fireToolCall(fake, event);
    assert.ok(v && v.block === true, `expected a block for: ${label}`);
    assert.ok(ALL_REASONS.includes(v.reason), `reason must be one of the fixed reasons, got: ${v.reason}`);
    assert.equal(v.reason, expected);
  };
  // wrong / missing event type
  await refuse("wrong event type", { type: "tool_result", toolName: "bash", input: { command: "ls" } }, REASONS.badInput);
  await refuse("missing event type", { toolName: "bash", input: { command: "ls" } }, REASONS.badInput);
  await refuse("unrelated event", { type: "session_start" }, REASONS.badInput);
  await refuse("non-object event (string)", "tool_call", REASONS.badInput);
  await refuse("non-object event (null)", null, REASONS.badInput);
  await refuse("non-object event (undefined)", undefined, REASONS.badInput);
  // missing tool name
  await refuse("missing toolName", { type: "tool_call", input: { command: "ls" } }, REASONS.badInput);
  // non-primitive tool names (the coercion trap: String(["read"]) === "read")
  await refuse("array toolName", { type: "tool_call", toolName: ["read"], input: {} }, REASONS.badInput);
  await refuse("array toolName (bash)", { type: "tool_call", toolName: ["bash"], input: {} }, REASONS.badInput);
  await refuse("object toolName", { type: "tool_call", toolName: { toolName: "read" }, input: {} }, REASONS.badInput);
  await refuse("function toolName", { type: "tool_call", toolName: function f() {}, input: {} }, REASONS.badInput);
  // missing or malformed input for the other allowlisted tools
  for (const toolName of ALLOWED_TOOLS.filter((t) => t !== "bash")) {
    await refuse(`${toolName} missing input`, { type: "tool_call", toolName }, REASONS.badInput);
    await refuse(`${toolName} null input`, { type: "tool_call", toolName, input: null }, REASONS.badInput);
    await refuse(`${toolName} array input`, { type: "tool_call", toolName, input: [] }, REASONS.badInput);
    await refuse(`${toolName} string input`, { type: "tool_call", toolName, input: "nope" }, REASONS.badInput);
    await refuse(`${toolName} number input`, { type: "tool_call", toolName, input: 42 }, REASONS.badInput);
  }
  // bash: missing, non-object, inherited or blank command
  await refuse("bash missing input", { type: "tool_call", toolName: "bash" }, REASONS.badInput);
  await refuse("bash null input", { type: "tool_call", toolName: "bash", input: null }, REASONS.badInput);
  await refuse("bash no command", { type: "tool_call", toolName: "bash", input: {} }, REASONS.badInput);
  await refuse("bash empty array input", { type: "tool_call", toolName: "bash", input: [] }, REASONS.badInput);
  await refuse("bash array input", { type: "tool_call", toolName: "bash", input: [1, 2, 3] }, REASONS.badInput);
  await refuse("bash non-string command", { type: "tool_call", toolName: "bash", input: { command: 42 } }, REASONS.badInput);
  await refuse("bash empty command", { type: "tool_call", toolName: "bash", input: { command: "" } }, REASONS.badInput);
  await refuse("bash blank command", { type: "tool_call", toolName: "bash", input: { command: "   " } }, REASONS.badInput);
  await refuse("bash inherited command", { type: "tool_call", toolName: "bash", input: Object.create({ command: "node -v" }) }, REASONS.badInput);
});

test("event accessors that throw are refused fail-closed with the fixed reason", async () => {
  const fake = activate();
  const a = await fireToolCall(fake, {
    type: "tool_call",
    get toolName() { throw new Error("boom"); },
    input: {},
  });
  assert.equal(a.block, true);
  assert.equal(a.reason, REASONS.error);
  const b = await fireToolCall(fake, {
    type: "tool_call",
    toolName: "bash",
    get input() { throw new Error("boom"); },
  });
  assert.equal(b.block, true);
  assert.equal(b.reason, REASONS.error);
});

test("refusal reasons never echo the input", async () => {
  const fake = activate();
  const canary = "canary-do-not-echo-7f3a9c";
  const v = await fireToolCall(fake, {
    type: "tool_call",
    toolName: "bash",
    input: { command: `node -v --${canary}` },
  });
  assert.equal(v.block, true);
  assert.equal(v.reason, REASONS.execute);
  assert.ok(!v.reason.includes(canary), "the reason must not contain the command text");
});

// ---- mutation controls: deliberately weakened guards must be caught. ----
// Each mutant is a one-line weakening of the real policy source, loaded
// from a data: URL. A mutant is caught when the suite's own cases disagree
// with it: at least one refuse row flips to allow (fail-open), and the
// specific behaviour the mutation targets is wrong against the mutant.
// (The unmutated policy already agrees with every row: per-row tests above.)

const policySource = () => readFileSync(new URL("../guard/policy.mjs", import.meta.url), "utf8");

async function loadMutant(mutate, name) {
  const src = policySource();
  const next = mutate(src);
  assert.notEqual(next, src, `${name}: the mutation did not change the policy source`);
  return import("data:text/javascript;base64," + Buffer.from(next, "utf8").toString("base64"));
}

function assertMutantCaught(name, mutate, probeCommand, describe) {
  test(`mutation ${name} is caught by the suite`, async () => {
    const m = await loadMutant(mutate, name);
    const flips = rows.filter((r) => r.expect === "refuse" && m.judgeBash(r.command).allow);
    assert.ok(
      flips.length > 0,
      `${name}: every refuse row still agrees — the suite would not catch this mutant (${describe})`
    );
    assert.equal(judgeBash(probeCommand).allow, false, `${name}: the real policy must refuse the probe (${describe})`);
    assert.equal(m.judgeBash(probeCommand).allow, true, `${name}: the mutant must (wrongly) allow the probe (${describe})`);
  });
}

// M1 — the exact-word deny list is disabled.
assertMutantCaught(
  "M1: deny list disabled",
  (src) => src.replace("if (BAD_EXACT.has(base)) return true;", "if (false) return true;"),
  "node --version",
  "badFirst no longer sees the exact deny words"
);

// M2 — fail-closed removed: a judging error becomes an ALLOW.
test("mutation M2 (fail-closed removed) is caught by the suite", async () => {
  const m = await loadMutant(
    (src) => src.replace("return { allow: false, reason: REASONS.error };", "return { allow: true };"),
    "M2"
  );
  const thrower = { get command() { throw new Error("boom"); } };
  const real = judgeToolCall("bash", thrower);
  assert.equal(real.allow, false, "the real policy is fail-closed");
  assert.equal(real.reason, REASONS.error);
  const wrong = m.judgeToolCall("bash", thrower);
  assert.equal(wrong.allow, true, "M2 must make a judging error allow the call");
});

// M3 — the strict tool allowlist is removed (everything allowed).
test("mutation M3 (allowlist removed) is caught by the suite", async () => {
  const m = await loadMutant(
    (src) =>
      src.replace("if (ALLOWED_TOOLS.includes(toolName)) return { allow: true };", "return { allow: true };"),
    "M3"
  );
  const real = judgeToolCall("mcp__daintree__query", {});
  assert.equal(real.allow, false, "the real policy refuses unknown tools");
  assert.equal(real.reason, REASONS.tool);
  const wrong = m.judgeToolCall("mcp__daintree__query", {});
  assert.equal(wrong.allow, true, "M3 must (wrongly) allow unknown tools");
});

// M4 — disable wrapper handling.
assertMutantCaught(
  "M4: wrapper handling disabled",
  (src) => src.replace("if (WRAPPERS.has(w)) {", "if (false && WRAPPERS.has(w)) {"),
  "sudo pip install x",
  "unsupported wrapper goes unrecognized"
);

// M6 — disable the leading-environment-assignment check.
assertMutantCaught(
  "M6: leading-assignment check disabled",
  (src) => src.replace('if (words[0].includes("=")) {', 'if (false && words[0].includes("=")) {'),
  "DEMO=ok ls",
  "a leading environment assignment goes unchecked"
);

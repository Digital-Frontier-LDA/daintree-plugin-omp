// closeGate synthetic regression. Pure offline: node:test + node:assert/strict
// (Node >= 22), synthetic normalized evidence only, no network, no terminal
// or control calls. Run `node --test` from the candidate directory.
//
// The evidence passed to the gate is NORMALIZED by the caller; it is not raw
// Daintree tool output (e.g. Daintree 0.54.0 always reports inputLine as
// unknown, so per-read editorBlank proof must come from the caller's own
// screen reads). The verdict is eligibility for terminal.closeOwned only,
// never proof of exit.

import test from "node:test";
import assert from "node:assert/strict";
import { closeGate } from "../tools/close-gate.mjs";

// Baseline: a full, consistent, eligible set of normalized evidence.
const BASE = {
  terminalId: "pi-worker-7f3a",
  now: 1_006_500, // == latest read; freshness window is exactly 0 ms here
  launched: [{ terminalId: "pi-worker-7f3a", agentIncarnation: 3, spawnedAt: 900_000 }],
  status: {
    terminalId: "pi-worker-7f3a",
    agentIncarnation: 3,
    spawnedAt: 900_000,
    agentState: "waiting",
    waitingReason: "prompt",
    lastHandback: {
      report: "done",
      submissionToken: "tok-latest-01",
      complete: true,
      truncated: false,
      placeholder: false,
      savedAt: 1_000_000,
    },
  },
  ownedIds: ["pi-worker-7f3a", "other-owned-pane"],
  closeOwnedAvailable: true,
  priorRefusal: false,
  lastSentToken: "tok-latest-01",
  pending: {
    unresolvedWork: false, question: false, approval: false,
    queuedInput: false, typedInput: false, decisions: false, driverClaim: false,
  },
  reads: [
    { terminalId: "pi-worker-7f3a", agentIncarnation: 3, spawnedAt: 900_000, readAt: 1_003_000, screen: "S1 blank rows between the rules", input: "", editorBlank: true },
    { terminalId: "pi-worker-7f3a", agentIncarnation: 3, spawnedAt: 900_000, readAt: 1_006_500, screen: "S1 blank rows between the rules", input: "", editorBlank: true },
  ],
};

const facts = (patch = {}) => {
  const f = structuredClone(BASE);
  for (const [k, v] of Object.entries(patch)) f[k] = v;
  return f;
};
// Nested builders: clone the baseline part, drop keys, then apply a patch.
const S = (patch = {}, drop = []) => { const s = structuredClone(BASE.status); for (const k of drop) delete s[k]; return Object.assign(s, patch); };
const P = (patch = {}) => Object.assign(structuredClone(BASE.pending), patch);
const R = (patch = {}) => structuredClone(BASE.reads).map((r, i) => (patch[i] ? Object.assign({}, r, patch[i]) : r));
const HB = (patch = {}) => Object.assign(structuredClone(BASE.status.lastHandback), patch);

// ---------------------------------------------------------------------------
// Refusal table: one perturbation per row, exact first reason expected.
// Named control rows: "id swap:" (launch, status, read), "stale:" (launch
// spawnedAt, read spawnedAt, now past the freshness bound), "blank:" (screen,
// typed draft), "duplicate" (own-launch records, owned records, read times).
// ---------------------------------------------------------------------------
const REFUSALS = [
  ["facts is null", () => null, "invalid-facts"],
  ["facts is a primitive", () => 42, "invalid-facts"],
  ["facts is a class instance", () => { class Pane {} return new Pane(); }, "invalid-facts"],
  ["facts has an accessor property", () => { const g = {}; Object.defineProperty(g, "terminalId", { get: () => "pi-worker-7f3a", enumerable: true }); return g; }, "invalid-facts"],
  ["facts has a non-enumerable own property", () => { const n = { terminalId: "pi-worker-7f3a" }; Object.defineProperty(n, "hidden", { value: 1, enumerable: false }); return n; }, "invalid-facts"],
  ["unknown top-level key", () => facts({ extra: 1 }), "unknown-field"],
  ["terminal id missing", () => facts({ terminalId: undefined }), "terminal-id-invalid"],
  ["empty terminal id", () => facts({ terminalId: "" }), "terminal-id-invalid"],
  ["terminal id with trailing space", () => facts({ terminalId: "pi-worker-7f3a " }), "terminal-id-invalid"],
  ["now missing", () => facts({ now: undefined }), "now-invalid"],
  ["now fractional", () => facts({ now: 1.5 }), "now-invalid"],
  ["launched missing", () => facts({ launched: undefined }), "launched-missing"],
  ["launched not an array", () => facts({ launched: {} }), "launched-missing"],
  ["launch row not evidence", () => facts({ launched: ["pi-worker-7f3a"] }), "launched-row-invalid"],
  ["launch row unknown key", () => facts({ launched: [{ terminalId: "pi-worker-7f3a", agentIncarnation: 3, spawnedAt: 900_000, host: "x" }] }), "launched-unknown-field"],
  ["launch row fractional incarnation", () => facts({ launched: [{ terminalId: "pi-worker-7f3a", agentIncarnation: 3.5, spawnedAt: 900_000 }] }), "launched-row-invalid"],
  ["launch row missing fields", () => facts({ launched: [{ terminalId: "pi-worker-7f3a", spawnedAt: 900_000 }] }), "launched-row-invalid"],
  ["duplicate own-launch records", () => facts({ launched: [structuredClone(BASE.launched[0]), structuredClone(BASE.launched[0])] }), "own-launch-duplicate"],
  ["id swap: own record for another pane", () => facts({ launched: [{ terminalId: "pi-other", agentIncarnation: 3, spawnedAt: 900_000 }] }), "not-own-launch"],
  ["status missing", () => facts({ status: undefined }), "status-missing"],
  ["status not evidence", () => facts({ status: [] }), "status-missing"],
  ["status unknown key", () => facts({ status: S({ extra: 1 }) }), "status-unknown-field"],
  ["id swap: status of another pane", () => facts({ status: S({ terminalId: "pi-other" }) }), "status-id-mismatch"],
  ["incarnation mismatch", () => facts({ status: S({ agentIncarnation: 4 }) }), "incarnation-mismatch"],
  ["incarnation invalid", () => facts({ status: S({ agentIncarnation: "3" }) }), "incarnation-invalid"],
  ["stale: launch spawnedAt older than status", () => facts({ launched: [{ terminalId: "pi-worker-7f3a", agentIncarnation: 3, spawnedAt: 800_000 }] }), "spawned-at-mismatch"],
  ["status spawnedAt invalid", () => facts({ status: S({ spawnedAt: -1 }) }), "spawned-at-invalid"],
  ["status spawnedAt missing", () => facts({ status: S({}, ["spawnedAt"]) }), "spawned-at-invalid"],
  ["savedAt refused before spawnedAt: both defective", () => {
    const h = structuredClone(BASE.status.lastHandback);
    delete h.savedAt;
    const s = S({}, ["spawnedAt"]);
    s.lastHandback = h;
    return facts({ status: s });
  }, "handback-time-invalid"],
  ["saved before launch", () => facts({status: S({lastHandback: HB({savedAt:899999})})}), "handback-before-launch"],
  ["ownedIds missing", () => facts({ ownedIds: undefined }), "owned-list-invalid"],
  ["ownedIds row not clean", () => facts({ ownedIds: ["pi-worker-7f3a", "  "] }), "owned-list-invalid"],
  ["duplicate owned records", () => facts({ ownedIds: ["pi-worker-7f3a", "pi-worker-7f3a"] }), "owned-duplicate"],
  ["id not in owned list", () => facts({ ownedIds: ["pi-other"] }), "not-in-owned-list"],
  ["close route false", () => facts({ closeOwnedAvailable: false }), "no-close-owned-route"],
  ["close route missing", () => facts({ closeOwnedAvailable: undefined }), "no-close-owned-route"],
  ["prior refusal", () => facts({ priorRefusal: true }), "prior-refusal"],
  ["prior refusal ambiguous", () => facts({ priorRefusal: undefined }), "prior-refusal-unknown"],
  ["handback missing", () => facts({ status: S({ lastHandback: undefined }) }), "no-handback"],
  ["handback not evidence", () => facts({ status: S({ lastHandback: "done" }) }), "no-handback"],
  ["handback unknown key", () => facts({ status: S({ lastHandback: HB({ extra: 1 }) }) }), "handback-unknown-field"],
  ["handback not done", () => facts({ status: S({ lastHandback: HB({ report: "progress" }) }) }), "handback-not-done"],
  ["handback incomplete", () => facts({ status: S({ lastHandback: HB({ complete: false }) }) }), "handback-incomplete"],
  ["handback truncated", () => facts({ status: S({ lastHandback: HB({ truncated: true }) }) }), "handback-truncated"],
  ["handback placeholder", () => facts({ status: S({ lastHandback: HB({ placeholder: true }) }) }), "handback-placeholder"],
  ["handback token blank", () => facts({ status: S({ lastHandback: HB({ submissionToken: "   " }) }) }), "handback-token-invalid"],
  ["handback savedAt not a safe integer", () => facts({ status: S({ lastHandback: HB({ savedAt: 1e30 }) }) }), "handback-time-invalid"],
  ["handback savedAt missing", () => { const h = structuredClone(BASE.status.lastHandback); delete h.savedAt; return facts({ status: S({ lastHandback: h }) }); }, "handback-time-invalid"],
  ["handback token not latest (sent newer)", () => facts({ lastSentToken: "tok-newer" }), "handback-not-latest"],
  ["handback token not latest (queued mismatch)", () => facts({ lastSentToken: undefined, queuedToken: "tok-old" }), "handback-not-latest"],
  ["no assignment tokens", () => facts({ lastSentToken: undefined, queuedToken: undefined }), "no-assignment-token"],
  ["sent token blank", () => facts({ lastSentToken: " " }), "assignment-token-invalid"],
  ["queued token padded", () => facts({ queuedToken: " tok " }), "assignment-token-invalid"],
  ["sent and queued disagree", () => facts({ lastSentToken: "a", queuedToken: "b" }), "assignment-ambiguous"],
  ["pending missing", () => facts({ pending: undefined }), "pending-missing"],
  ["pending unknown key", () => facts({ pending: P({ notes: false }) }), "pending-unknown"],
  ["pending flag missing", () => { const p = structuredClone(BASE.pending); delete p.approval; return facts({ pending: p }); }, "pending:approval"],
  ["pending flag true", () => facts({ pending: P({ question: true }) }), "pending:question"],
  ["pending flag non-boolean", () => facts({ pending: P({ driverClaim: "no" }) }), "pending:driverClaim"],
  ["agent working", () => facts({ status: S({ agentState: "working" }) }), "state-not-settled"],
  ["agent state missing", () => facts({ status: S({}, ["agentState"]) }), "state-not-settled"],
  ["waiting without prompt reason", () => facts({ status: S({ agentState: "waiting", waitingReason: "idle" }) }), "waiting-not-at-prompt"],
  ["completed without completion proof", () => facts({ status: S({ agentState: "completed", independentCompletion: false }, ["waitingReason"]) }), "completion-not-proven"],
  ["completed yet carrying waitingReason", () => facts({ status: S({ agentState: "completed", waitingReason: "prompt", independentCompletion: true }) }), "state-proof-conflict"],
  ["waiting yet carrying completion proof", () => facts({ status: S({ independentCompletion: true }) }), "state-proof-conflict"],
  ["reads missing", () => facts({ reads: undefined }), "needs-two-reads"],
  ["only one read", () => facts({ reads: structuredClone(BASE.reads).slice(0, 1) }), "needs-two-reads"],
  ["three reads", () => facts({ reads: [...structuredClone(BASE.reads), structuredClone(BASE.reads[1])] }), "needs-two-reads"],
  ["read row not evidence", () => facts({ reads: ["s", "s"] }), "read-row-invalid"],
  ["read row unknown key", () => facts({ reads: R({ 0: { extra: 1 } }) }), "read-unknown-field"],
  ["id swap: read of another pane", () => facts({ reads: R({ 0: { terminalId: "pi-other" } }) }), "read-binding-mismatch"],
  ["stale: read spawnedAt differs", () => facts({ reads: R({ 0: { spawnedAt: 800_000 } }) }), "read-binding-mismatch"],
  ["read time negative", () => facts({ reads: R({ 0: { readAt: -1 } }) }), "read-time-invalid"],
  ["read screen missing", () => facts({ reads: R({ 0: { screen: undefined } }) }), "read-no-screen"],
  ["blank: read screen whitespace only", () => facts({ reads: R({ 0: { screen: "   " } }) }), "screen-blank"],
  ["blank: second read has a typed draft", () => facts({ reads: R({ 1: { input: "drafting a reply" } }) }), "editor-not-blank"],
  ["editorBlank not true", () => facts({ reads: R({ 0: { editorBlank: false } }) }), "editor-not-blank"],
  ["read before handback saved", () => facts({ reads: R({ 0: { readAt: 999_999 } }) }), "read-pre-handback"],
  ["read times identical", () => facts({ reads: R({ 1: { readAt: 1_003_000 } }) }), "read-duplicate"],
  ["reads out of order", () => facts({ reads: structuredClone(BASE.reads).reverse() }), "read-out-of-order"],
  ["reads gap under 3 s", () => facts({ reads: R({ 1: { readAt: 1_005_999 } }) }), "reads-too-close"],
  ["screen changed between reads", () => facts({ reads: R({ 1: { screen: "a new line appeared" } }) }), "screen-changed"],
  ["now before latest read", () => facts({ now: 1_000_000 }), "now-before-read"],
  ["stale: now more than 5 s after latest read", () => facts({ now: 1_011_501 }), "evidence-stale"],
];

test("closeGate: refusal table (per-refusal fixtures)", async (t) => {
  for (const [name, build, expected] of REFUSALS) {
    await t.test(name, () => {
      let res;
      assert.doesNotThrow(() => { res = closeGate(build()); }, `never throw: ${name}`);
      assert.deepEqual(res, { close: false, reason: expected }, name);
    });
  }
});

// ---------------------------------------------------------------------------
// Positive paths: intact eligibility.
// ---------------------------------------------------------------------------
const ELIGIBLE = { close: true, route: "terminal.closeOwned" };

const POSITIVES = [
  ["baseline: waiting at prompt", () => facts()],
  ["independent completion proof", () => facts({ status: S({ agentState: "completed", independentCompletion: true }, ["waitingReason"]) })],
  ["waiting with explicit non-completion flag", () => facts({ status: S({ independentCompletion: false }) })],
  ["queued-only token", () => facts({ lastSentToken: undefined, queuedToken: "tok-latest-01" })],
  ["sent and queued tokens both present and equal", () => facts({ queuedToken: "tok-latest-01" })],
  ["reads exactly 3000 ms apart, now exactly at latest read", () => facts({ now: 1_006_000, reads: R({ 1: { readAt: 1_006_000 } }) })],
  ["now exactly 5 s after latest read", () => facts({ now: 1_011_500 })],
  ["zero incarnation and spawnedAt are legal", () => facts({
    launched: [{ terminalId: "pi-worker-7f3a", agentIncarnation: 0, spawnedAt: 0 }],
    status: S({ agentIncarnation: 0, spawnedAt: 0 }),
    reads: R({ 0: { agentIncarnation: 0, spawnedAt: 0 }, 1: { agentIncarnation: 0, spawnedAt: 0 } }),
  })],
  ["a second, different pane coexists in launched and owned list", () => facts({
    launched: [{ terminalId: "pi-other", agentIncarnation: 2, spawnedAt: 850_000 }, structuredClone(BASE.launched[0])],
    ownedIds: ["pi-other", "pi-worker-7f3a"],
  })],
];

test("closeGate: positive paths", async (t) => {
  for (const [name, build] of POSITIVES) {
    await t.test(name, () => {
      assert.deepEqual(closeGate(build()), ELIGIBLE, name);
    });
  }
});

test("positive verdict is eligibility only: it never claims exit or closure", () => {
  const res = closeGate(facts());
  assert.equal(res.close, true);
  assert.equal(res.route, "terminal.closeOwned");
  for (const key of Object.keys(res)) {
    assert.ok(!String(res[key]).toLowerCase().includes("exit"), `no exit claim in ${key}`);
    assert.ok(!String(res[key]).toLowerCase().includes("closed"), `no closed claim in ${key}`);
  }
});

// ---------------------------------------------------------------------------
// Evidence hygiene: own data properties only, no arbitrary key reflection.
// ---------------------------------------------------------------------------
test("accessors and non-own/non-enumerable properties are rejected", async (t) => {
  await t.test("getter property is not evidence", () => {
    const g = {};
    Object.defineProperty(g, "terminalId", { get: () => "pi-worker-7f3a", enumerable: true });
    assert.deepEqual(closeGate(g), { close: false, reason: "invalid-facts" });
  });
  await t.test("non-enumerable own property is not evidence", () => {
    const n = { terminalId: "pi-worker-7f3a" };
    Object.defineProperty(n, "hidden", { value: 1, enumerable: false });
    assert.deepEqual(closeGate(n), { close: false, reason: "invalid-facts" });
  });
  await t.test("non-plain prototype is rejected before any property read", () => {
    // The gate reads f.terminalId, f.status, ... directly, which goes through
    // the prototype chain. Only plain objects (Object.prototype or null) are
    // trusted; an inherited accessor could otherwise be invoked. The check
    // fires before any own property is read, so the planted getter never runs.
    let called = false;
    const f = Object.create({ extra: () => { called = true; } });
    Object.assign(f, facts());
    assert.deepEqual(closeGate(f), { close: false, reason: "invalid-facts" });
    assert.equal(called, false, "inherited accessor must never be invoked");
  });
  await t.test("null prototype is still plain: accepted when otherwise complete", () => {
    const f = Object.create(null);
    Object.assign(f, facts());
    assert.equal(Object.getPrototypeOf(f), null);
    assert.deepEqual(closeGate(f), ELIGIBLE, "null-prototype evidence is plain evidence");
  });
});

// ---------------------------------------------------------------------------
// Invariants: determinism and first-refusal.
// ---------------------------------------------------------------------------
test("determinism: identical evidence gives identical verdicts", () => {
  assert.deepEqual(closeGate(facts()), closeGate(facts()));
  assert.deepEqual(
    closeGate(facts({ priorRefusal: true })),
    closeGate(facts({ priorRefusal: true })),
  );
});

test("first refusal wins when several faults coexist", () => {
  assert.deepEqual(closeGate(facts({ priorRefusal: true, lastSentToken: "other" })), { close: false, reason: "prior-refusal" });
  assert.deepEqual(
    closeGate(facts({ status: S({ agentState: "working" }), pending: P({ question: true }) })),
    { close: false, reason: "pending:question" },
  );
});

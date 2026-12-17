// closeGate — compact shared reference implementation of the Pi pane close
// gate (Daintree). Decides ELIGIBILITY for terminal.closeOwned only.
//
// A positive verdict is eligibility, never proof of exit: the caller closes
// through the ownership-enforcing route, then confirms the pane left the
// owned list and its process exited. Never retry a refused close.
//
// The input is normalized evidence assembled by the caller, NOT raw Daintree
// tool responses. Normalization is the caller's job (e.g. Daintree 0.54.0
// always reports inputLine as unknown, so per-read editorBlank proof must
// come from the caller's own screen reads).
//
// Pure: no terminal, control, network, or filesystem calls. Returns the
// first refusal; never throws (unexpected input -> "invalid-facts"). Unknown
// keys, invalid values, accessor properties, non-own data, and duplicate
// records fail closed; nothing is coerced.
//
// Evidence shape (exact key sets; all numbers nonnegative safe integers):
//   terminalId          pane id, no surrounding whitespace
//   now                 local clock stamped by the caller at evaluation; a
//                       local guard freshness bound, not a protocol field
//   launched            own agent.launch records; exactly one for terminalId:
//                       { terminalId, agentIncarnation, spawnedAt }
//   status              normalized terminal.getStatus for that pane, bound to
//                       the launch record by (terminalId, agentIncarnation,
//                       spawnedAt); agentState "waiting" requires
//                       waitingReason "prompt"; "completed" requires the
//                       independentCompletion proof flag true
//   ownedIds            terminal.list({ owned: true }) read just before
//                       closing; no duplicate records
//   closeOwnedAvailable exactly true (ownership-enforcing route available)
//   priorRefusal        exactly false (unambiguous no-prior-refusal)
//   lastSentToken / queuedToken
//                       latest assignment sent / queued; nonblank, no
//                       surrounding whitespace; if both present, must agree
//   pending             all seven flags explicitly false, no other keys
//   reads               exactly two post-handback screen reads, each bound to
//                       the pane, strictly after lastHandback.savedAt, at
//                       least 3000 ms apart, identical nonblank screen,
//                       input exactly "" and editorBlank true per read
//
// Freshness: now must be at least the latest read and at most 5 s after it
// (local guard; evidence older than that is refused as stale).

const TOP = ["terminalId", "now", "launched", "status", "ownedIds", "closeOwnedAvailable", "priorRefusal", "lastSentToken", "queuedToken", "pending", "reads"];
const LAUNCH = ["terminalId", "agentIncarnation", "spawnedAt"];
const STATUS = ["terminalId", "agentIncarnation", "spawnedAt", "agentState", "waitingReason", "independentCompletion", "lastHandback"];
const HANDBACK = ["report", "submissionToken", "complete", "truncated", "placeholder", "savedAt"];
const PENDING = ["unresolvedWork", "question", "approval", "queuedInput", "typedInput", "decisions", "driverClaim"];
const READ = ["terminalId", "agentIncarnation", "spawnedAt", "readAt", "screen", "input", "editorBlank"];
const READ_GAP_MS = 3000; // minimum gap between the two post-handback reads
const NOW_LAG_MS = 5000;  // local guard: at most this far after the latest read

export function closeGate(facts) {
  try {
    return evaluate(facts);
  } catch {
    return refuse("invalid-facts");
  }
}

function refuse(reason) {
  return { close: false, reason };
}

// A plain object consisting solely of own, enumerable, data properties.
// Rejects class instances, null prototypes of other shapes, getters, setters,
// and non-enumerable own properties.
function isEvidence(v) {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return false;
  for (const key of Reflect.ownKeys(v)) {
    const d = Object.getOwnPropertyDescriptor(v, key);
    if (typeof key !== "string" || !d || !("value" in d) || !d.enumerable) return false;
  }
  return true;
}

function hasUnknown(o, allowed) {
  for (const k of Object.keys(o)) {
    if (!allowed.includes(k)) return true;
  }
  return false;
}

// Nonblank with no surrounding whitespace (ids and tokens).
function isClean(s) {
  return typeof s === "string" && s.length > 0 && s === s.trim();
}

// Nonnegative safe integer (times and counts).
function isSafeInt(v) {
  return Number.isSafeInteger(v) && v >= 0;
}

function evaluate(f) {
  if (!isEvidence(f)) return refuse("invalid-facts");
  if (hasUnknown(f, TOP)) return refuse("unknown-field");
  if (!isClean(f.terminalId)) return refuse("terminal-id-invalid");
  const id = f.terminalId;
  if (!isSafeInt(f.now)) return refuse("now-invalid");

  // Own launch: exactly one record for this pane.
  if (!Array.isArray(f.launched)) return refuse("launched-missing");
  let mine = null;
  for (const row of f.launched) {
    if (!isEvidence(row)) return refuse("launched-row-invalid");
    if (hasUnknown(row, LAUNCH)) return refuse("launched-unknown-field");
    if (!isClean(row.terminalId) || !isSafeInt(row.agentIncarnation) || !isSafeInt(row.spawnedAt)) {
      return refuse("launched-row-invalid");
    }
    if (row.terminalId === id) {
      if (mine) return refuse("own-launch-duplicate");
      mine = row;
    }
  }
  if (!mine) return refuse("not-own-launch");

  // Current status, bound to the launch record. The saved handback timestamp
  // is checked BEFORE the status spawnedAt binding, so an invalid or missing
  // savedAt surfaces as handback-time-invalid in isolation (regression: the
  // "handback savedAt missing" row must not be shadowed by a spawnedAt reason).
  const s = f.status;
  if (!isEvidence(s)) return refuse("status-missing");
  if (hasUnknown(s, STATUS)) return refuse("status-unknown-field");
  if (s.terminalId !== id) return refuse("status-id-mismatch");
  if (!isSafeInt(s.agentIncarnation)) return refuse("incarnation-invalid");
  if (s.agentIncarnation !== mine.agentIncarnation) return refuse("incarnation-mismatch");

  // Saved done handback answering the latest assignment.
  const h = s.lastHandback;
  if (!isEvidence(h)) return refuse("no-handback");
  if (hasUnknown(h, HANDBACK)) return refuse("handback-unknown-field");
  if (h.report !== "done") return refuse("handback-not-done");
  if (h.complete !== true) return refuse("handback-incomplete");
  if (h.truncated !== false) return refuse("handback-truncated");
  if (h.placeholder !== false) return refuse("handback-placeholder");
  if (!isClean(h.submissionToken)) return refuse("handback-token-invalid");
  if (!isSafeInt(h.savedAt)) return refuse("handback-time-invalid");

  // Finish the status binding now that the handback timestamp is vetted.
  if (!isSafeInt(s.spawnedAt)) return refuse("spawned-at-invalid");
  if (s.spawnedAt !== mine.spawnedAt) return refuse("spawned-at-mismatch");

  // Chronology: a handback saved before the pane (re)started cannot be this
  // pane's result.
  if (h.savedAt < s.spawnedAt) return refuse("handback-before-launch");

  // Positive owned inventory, ownership-enforcing route, no prior refusal.
  if (!Array.isArray(f.ownedIds)) return refuse("owned-list-invalid");
  const owned = new Set();
  for (const x of f.ownedIds) {
    if (!isClean(x)) return refuse("owned-list-invalid");
    if (owned.has(x)) return refuse("owned-duplicate");
    owned.add(x);
  }
  if (!owned.has(id)) return refuse("not-in-owned-list");
  if (f.closeOwnedAvailable !== true) return refuse("no-close-owned-route");
  if (f.priorRefusal === true) return refuse("prior-refusal");
  if (f.priorRefusal !== false) return refuse("prior-refusal-unknown");

  const { lastSentToken: sent, queuedToken: queued } = f;
  if (sent !== undefined && !isClean(sent)) return refuse("assignment-token-invalid");
  if (queued !== undefined && !isClean(queued)) return refuse("assignment-token-invalid");
  if (sent === undefined && queued === undefined) return refuse("no-assignment-token");
  if (sent !== undefined && queued !== undefined && sent !== queued) return refuse("assignment-ambiguous");
  if (h.submissionToken !== sent && h.submissionToken !== queued) return refuse("handback-not-latest");

  // Nothing outstanding: every flag present and explicitly false.
  const p = f.pending;
  if (!isEvidence(p)) return refuse("pending-missing");
  if (hasUnknown(p, PENDING)) return refuse("pending-unknown");
  for (const k of PENDING) {
    if (p[k] !== false) return refuse("pending:" + k);
  }

  // Settled agent with matching proof.
  if (s.agentState === "waiting") {
    if (s.waitingReason !== "prompt") return refuse("waiting-not-at-prompt");
    if (s.independentCompletion !== undefined && s.independentCompletion !== false) {
      return refuse("state-proof-conflict");
    }
  } else if (s.agentState === "completed") {
    if (s.waitingReason !== undefined) return refuse("state-proof-conflict");
    if (s.independentCompletion !== true) return refuse("completion-not-proven");
  } else {
    return refuse("state-not-settled");
  }

  // Two fresh, same-pane, unchanged post-handback reads.
  const r = f.reads;
  if (!Array.isArray(r) || r.length !== 2) return refuse("needs-two-reads");
  const rows = [];
  for (const x of r) {
    if (!isEvidence(x)) return refuse("read-row-invalid");
    if (hasUnknown(x, READ)) return refuse("read-unknown-field");
    if (x.terminalId !== id || x.agentIncarnation !== s.agentIncarnation || x.spawnedAt !== s.spawnedAt) {
      return refuse("read-binding-mismatch");
    }
    if (!isSafeInt(x.readAt)) return refuse("read-time-invalid");
    if (typeof x.screen !== "string") return refuse("read-no-screen");
    if (x.screen.trim().length === 0) return refuse("screen-blank");
    if (x.input !== "") return refuse("editor-not-blank");
    if (x.editorBlank !== true) return refuse("editor-not-blank");
    if (x.readAt <= h.savedAt) return refuse("read-pre-handback");
    rows.push(x);
  }
  if (rows[1].readAt === rows[0].readAt) return refuse("read-duplicate");
  if (rows[1].readAt < rows[0].readAt) return refuse("read-out-of-order");
  if (rows[1].readAt - rows[0].readAt < READ_GAP_MS) return refuse("reads-too-close");
  if (rows[1].screen !== rows[0].screen) return refuse("screen-changed");

  // Local freshness guard around the latest read.
  if (f.now < rows[1].readAt) return refuse("now-before-read");
  if (f.now - rows[1].readAt > NOW_LAG_MS) return refuse("evidence-stale");

  return { close: true, route: "terminal.closeOwned" };
}

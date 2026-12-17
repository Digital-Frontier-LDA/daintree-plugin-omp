// Manifest validation + detection checks. Run with:
//   node --test test/manifest.test.mjs   (on heavy, never on the Mac)
// Static checks only (the plugin's own test suite, not a Daintree host test):
// the manifest is validated against the shape Daintree 0.54.0
// (revision 65dbea3a…) accepts for agent contributions, and its working-state
// detection patterns are exercised against the fixture in
// fixtures/detection-v1.json. No third-party dependencies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(new URL("../plugin.json", import.meta.url), "utf8"));
const agent = manifest.contributes.agents[0];
const fixture = JSON.parse(readFileSync(new URL("../fixtures/detection-v1.json", import.meta.url), "utf8"));

const SAFE_ID = /^[a-zA-Z0-9._-]+$/;

// The two reviewed working-row patterns, pinned as JavaScript literals with
// Daintree's default flags. Every match in this module goes through these
// constants (PRIMARY_RXS holds exactly them); the identity test asserts the
// manifest's primaryPatterns are exactly these two sources, in order, before
// any line is matched, so matching the literals is matching the manifest.
const RX_KEY = /^[ ]{1,2}⎋ Working… *$/im;
const RX_KEYLESS = /^[ ]{1,2}Working… *$/im;
const PRIMARY_RXS = [RX_KEY, RX_KEYLESS];

// Exact ordered identity: rows are the two pinned sources, in pinned order.
function assertPrimary(rows) {
  assert.deepEqual(rows, [RX_KEY.source, RX_KEYLESS.source]);
}

test("primaryPatterns are exactly the two pinned literals, in order, flags im", () => {
  assert.equal(RX_KEY.flags, "im", "the key literal carries Daintree's default flags");
  assert.equal(RX_KEYLESS.flags, "im", "the keyless literal carries Daintree's default flags");
  assertPrimary(agent.detection.primaryPatterns);
});

test("$schema points at Daintree's pinned plugin schema", () => {
  assert.match(manifest.$schema, /^https:\/\/raw\.githubusercontent\.com\/daintreehq\/daintree\/[0-9a-f]{40}\/schemas\/plugin\.schema\.json$/);
});

test("name / version / engines", () => {
  assert.equal(manifest.name, "digitalfrontier.omp");
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.engines.daintree, ">=0.54.0");
});

test("the only capability is agent:register", () => {
  assert.deepEqual(manifest.capabilities, ["agent:register"]);
});

test("no MCP, panels, settings, main or install actions", () => {
  for (const key of ["main", "activationEvents", "instanceMode", "mcpName", "scope"]) {
    assert.equal(manifest[key], undefined, `unexpected top-level key: ${key}`);
  }
  const contributes = Object.keys(manifest.contributes ?? {});
  for (const key of contributes) {
    assert.ok(["agents", "skills"].includes(key), `unexpected contribution: ${key}`);
  }
});

test("command is a bare binary name; discovery is passive", () => {
  assert.equal(agent.command, "omp");
  assert.match(agent.command, /^[a-z0-9][a-z0-9._-]*$/);
  // No package declaration: the pinned sources establish the CLI's flags and
  // output, not its package identity — off-PATH discovery stays passive,
  // via executableNames and nativePaths.
  assert.equal(agent.packages, undefined, "no npm/package declaration is verified for this agent");
  assert.deepEqual(agent.executableNames, ["omp"]);
  assert.equal(agent.nativePaths.length, 1, "one installed-location probe");
  for (const p of agent.nativePaths) {
    assert.ok(p.startsWith("~/") || p.startsWith("%"), `nativePath must be a passive probe path: ${p}`);
  }
  // The icon and skill references are declared and resolve to files that exist.
  assert.equal(agent.iconId, "./icons/omp.svg");
  assert.ok(readFileSync(new URL(`../${agent.iconId.replace(/^\.\//, "")}`, import.meta.url)).length > 0, "icon file must exist");
  for (const s of manifest.contributes.skills ?? []) {
    assert.ok(s.path && s.path.startsWith("./"), `skill path must be plugin-local: ${s.path}`);
  }
});

test("id does not collide with a Daintree built-in (0.54.0 list)", () => {
  const builtins = ["claude", "opencode", "aider", "gemini", "antigravity", "codex", "grok", "cursor", "copilot", "goose", "amp", "crush", "qwen", "kimi", "interpreter", "mistral", "kiro"];
  assert.ok(!builtins.includes(agent.id), `id ${agent.id} collides with a built-in`);
  assert.match(agent.id, SAFE_ID);
});

test("initialPromptForm: {prompt} exactly once, whole arg; headless caveat", () => {
  for (const mode of ["interactive", "headless"]) {
    const form = agent.initialPromptForm[mode];
    const args = form.args;
    assert.ok(args.length >= 1 && args.length <= 20, "form args bounded");
    const whole = args.filter((a) => a === "{prompt}");
    const embedded = args.filter((a) => a !== "{prompt}" && a.includes("{prompt}"));
    assert.equal(whole.length, 1, `${mode}: {prompt} must be exactly one whole arg`);
    assert.equal(embedded.length, 0, `${mode}: {prompt} must not be embedded in an arg`);
    for (const a of args) assert.ok(!a.includes("{sessionId}") && !a.includes("${"), `${mode}: no templates in the form`);
  }
  assert.equal(agent.initialPromptForm.headless.caveat, "exits-after-reply");
  assert.ok(!agent.initialPromptForm.interactive.caveat, "interactive mode has no caveat");
});

test("initialPromptForm pins the launch subcommand and end-of-options marker", () => {
  const forms = agent.initialPromptForm;
  // Both modes end with the literal prompt behind a `--` marker (docs/cli-reference.md:63-65):
  // subcommand-like and leading-dash prompts are delivered as message text.
  for (const mode of ["interactive", "headless"]) {
    const args = forms[mode].args;
    const promptAt = args.indexOf("{prompt}");
    assert.equal(args[promptAt - 1], "--", `${mode}: the prompt must be preceded by --`);
  }
  assert.deepEqual(forms.interactive.args, ["--", "{prompt}"]);
  assert.deepEqual(forms.headless.args, ["-p", "--", "{prompt}"]);
  // The explicit `omp launch` subcommand (docs/cli-reference.md:8-15): a
  // subcommand-like first positional runs that subcommand, so the documented
  // fix is `omp launch <word>`. With the agent's args empty, Daintree splices
  // the subcommand word right after the command (appendPromptForm).
  for (const mode of ["interactive", "headless"]) {
    assert.deepEqual(forms[mode].subcommand, { name: "launch", "replaces": "launch" });
  }
});

test("detection respects schema bounds", () => {
  const d = agent.detection;
  assert.ok(Array.isArray(d.primaryPatterns) && d.primaryPatterns.length >= 1, "detection needs primaryPatterns");
  for (const p of d.primaryPatterns) {
    assert.ok(p.length >= 1 && p.length <= 256, `pattern too long: ${p}`);
  }
  // Compilability is not re-derived here: RX_KEY and RX_KEYLESS load as valid
  // RegExp literals (an invalid one would throw at module load), and the
  // identity test proves the manifest's strings are exactly their sources, in
  // order. The other states (fallback, boot-complete, prompt, completion,
  // hints) must stay absent — the declaration test below checks that.
  assert.ok(d.scanLineCount >= 1 && d.scanLineCount <= 1000);
  assert.ok(d.primaryConfidence >= 0 && d.primaryConfidence <= 1);
  // Only fields the pinned Daintree schema accepts (agents.ts AgentDetectionConfigSchema).
  const allowed = new Set(["primaryPatterns", "fallbackPatterns", "bootCompletePatterns", "promptPatterns", "promptHintPatterns", "completionPatterns", "scanLineCount", "promptScanLineCount", "debounceMs", "promptFastPathMinQuietMs", "primaryConfidence", "fallbackConfidence", "promptConfidence", "completionConfidence", "titleStatePatterns"]);
  for (const key of Object.keys(d)) assert.ok(allowed.has(key), `unknown detection field: ${key}`);
});

// Detection against fixtures, modeling Daintree's default compile: each of
// the two primary patterns is the pinned literal RX_KEY or RX_KEYLESS (flags
// im — Daintree's default flags for the declared strings, which the identity
// test proves identical to the manifest's sources, in order) and is tested
// once over a single ANSI-stripped window — the last scanLineCount (10)
// physical lines joined with \n — not line by line. The patterns are anchored
// (^…$) and use only literal ASCII spaces — no \s, no row bridging — so only
// a physical line that IS the working row counts: pad + lead + " " + label,
// where lead is empty or " ⎋" (src/ui/styles/dock/working.ts:75,151-152).
// Both forms require exactly one or two leading ASCII spaces — the terminal
// inset (0 in tight, 1 in normal, src/ui/styles/terminal-padding.ts:9-11)
// plus the renderer's single lead or separator space — exactly one space
// after the key, and optionally trailing ASCII spaces; an unpadded row and a
// three-space row do not match, and a titled or tok/s-docked row carries a
// non-space trailer, outside the claim (no-title sessions, token rate off).
// A mention of the string mid-line (a file name, a draft), or a fragment of
// a wrapped row does not count. Maintenance runs are a different look: a
// spinner frame leads a muted line ending in `(⎋ to cancel)` — never a
// primary match.
const STRIP_ANSI = /\x1b\[[0-9;]*[A-Za-z]/g;

function detect(screenLines, rxs) {
  const window = screenLines
    .slice(-agent.detection.scanLineCount)
    .map((line) => line.replace(STRIP_ANSI, ""))
    .join("\n");
  return rxs.some((rx) => rx.test(window));
}

test("the manifest declares exactly the two grounded working-row patterns", () => {
  assert.deepEqual(agent.detection.primaryPatterns, [
    "^[ ]{1,2}⎋ Working… *$",
    "^[ ]{1,2}Working… *$",
  ]);
  // No generic input hint, no boot/completion guesses: "working" is the only
  // state this plugin claims (the Pi PR #8 lesson).
  for (const key of ["fallbackPatterns", "bootCompletePatterns", "promptPatterns", "promptHintPatterns", "completionPatterns"]) {
    assert.equal(agent.detection[key], undefined, `${key} must stay absent`);
  }
});

test("a reordered declaration is rejected: both compile, order is pinned", () => {
  // The swap holds the same two compiling literals, in the other order.
  const reordered = [RX_KEYLESS.source, RX_KEY.source];
  assert.deepEqual([...reordered].sort(), [RX_KEY.source, RX_KEYLESS.source].sort(), "the swap holds the same two compiled literals");
  assert.throws(() => assertPrimary(reordered), { code: "ERR_ASSERTION" });
});

test("an altered-but-anchored pattern is rejected: it compiles, it is not pinned", () => {
  // Three ASCII dots instead of the U+2026 ellipsis: anchored, same flags,
  // not a pinned source, and it misses the exact row.
  const ALTERED = /^[ ]{1,2}Working\.\.\. *$/im;
  assert.ok(ALTERED.source.startsWith("^") && ALTERED.source.endsWith("$"), "the alteration stays anchored");
  assert.equal(ALTERED.flags, "im", "the alteration compiles with the same default flags");
  assert.throws(() => assertPrimary([RX_KEY.source, ALTERED.source]), { code: "ERR_ASSERTION" });
  assert.ok(ALTERED.test(" Working..."), "the altered pattern detects the three-ASCII-dot row");
  assert.ok(!ALTERED.test(" Working…"), "the altered pattern must not detect the exact row");
  assert.ok(RX_KEYLESS.test(" Working…"), "the pinned keyless literal still detects the exact row");
});

test("the fixture cites its working lines to source", () => {
  for (const { line, cite } of fixture.working) {
    assert.ok(typeof cite === "string" && cite.length > 0, `working line needs a file:line cite: ${JSON.stringify(line)}`);
  }
});

test("working rows are detected (all fixture working lines)", () => {
  for (const { line } of fixture.working) {
    assert.ok(detect([line], PRIMARY_RXS), `not detected as working: ${JSON.stringify(line)}`);
  }
});

test("fresh negatives: a spinner-led maintenance line is NOT the working row", () => {
  for (const { line, note } of fixture.notWorking) {
    assert.ok(!detect([line], PRIMARY_RXS), `false positive (${note}): ${JSON.stringify(line)}`);
  }
});

test("padded rows detect at both density insets", () => {
  // The leading spaces are not variable: the terminal inset is 0 in tight and
  // 1 in normal (src/ui/styles/terminal-padding.ts:9-11), and the renderer
  // adds one lead or separator space, so a row carries exactly one (tight)
  // or two (normal) leading spaces in both forms, with or without trailing
  // spaces (src/ui/styles/dock/working.ts:75,151-152).
  for (const line of [" ⎋ Working…", "  ⎋ Working…", " Working…", "  Working…  "]) {
    assert.ok(detect([line], PRIMARY_RXS), `not detected as working: ${JSON.stringify(line)}`);
  }
});

test("ANSI-styled rows are detected after the window is ANSI-stripped", () => {
  const dim = (s) => `\x1b[2m${s}\x1b[0m`;
  const accent = (s) => `\x1b[38;5;147m${s}\x1b[0m`;
  // The lead (space + glyph) is drawn in one color, the label in its tier,
  // the pad and separator plain (src/ui/styles/dock/working.ts:75-78,147-152);
  // both rows are normal-density (two leading spaces after stripping).
  const keyRow = ` ${dim(" ⎋")} ${accent("Working…")}`;
  const keylessRow = `  ${accent("Working…")}`;
  assert.ok(detect([keyRow], PRIMARY_RXS), "styled key-glyph row");
  assert.ok(detect([keylessRow], PRIMARY_RXS), "styled keyless row");
});

test("a wrapped key row's fragments are not the working row", () => {
  // A narrow pane can split the row across physical lines. Neither fragment
  // is a valid standalone row, and the patterns cannot bridge the newline —
  // literal spaces only, no \s — so the fragments do not detect.
  assert.ok(!detect(["  ⎋ Work", "ing…"], PRIMARY_RXS), "fragments must not match");
  // A key fragment followed by a valid independent padded keyless row does
  // detect: the row, not the fragment, carries the state.
  assert.ok(detect(["  ⎋", "  Working…"], PRIMARY_RXS), "a valid padded row in the window detects");
});

test("a working row outside the last-10-line window is not detected", () => {
  const fill = Array.from({ length: 10 }, () => "still thinking about the plan");
  assert.ok(!detect(["  ⎋ Working…", ...fill], PRIMARY_RXS), "a row pushed out of the window must not match");
});

test("the working message pattern matches the exact source string, not a near-miss", () => {
  const keylessRx = RX_KEYLESS;
  assert.ok(keylessRx.test(" Working…"), "must match the tight keyless row, one leading space (U+2026 ellipsis, working.ts:14; inset 0, src/ui/styles/terminal-padding.ts:9-11)");
  assert.ok(!keylessRx.test("Working…"), "a bare label with no pad is prose, not the row (working.ts:151)");
  assert.ok(!keylessRx.test("Working..."), "must not match three ASCII dots");
  assert.ok(!keylessRx.test("Working"), "must not match the bare word");
  assert.ok(!keylessRx.test("\tWorking…"), "a tab is not an ASCII-space pad");
  const keyRx = RX_KEY;
  assert.ok(keyRx.test("  ⎋ Working…"), "must match the normal key-glyph row, two leading spaces (working.ts:85; styles/dock/working.ts:75,151-152; inset 1, src/ui/styles/terminal-padding.ts:9-11)");
  assert.ok(!keyRx.test("⎋ Working…"), "the row never starts at column 0: the lead's space precedes the glyph even in tight (src/ui/styles/terminal-padding.ts:9-11; styles/dock/working.ts:75,151-152)");
  assert.ok(!keyRx.test("  ⎋Working…"), "exactly one space sits between the key and the label");
  assert.ok(!keyRx.test("  ⎋  Working…"), "exactly one space sits between the key and the label");
  assert.ok(!keyRx.test("  ⎋\tWorking…"), "the separator is an ASCII space, not a tab");
  assert.ok(!keyRx.test("Working…"), "the no-key form is a separate pattern, not a loose match on the key form");
});

test("resume block matches the pinned Daintree resume schema", () => {
  const r = agent.resume;
  assert.equal(r.kind, "session-id");
  const once = (args) => args.join("\0").split("{sessionId}").length === 2;
  assert.ok(once(r.args), "resume.args must hold {sessionId} exactly once");
  assert.ok(once(r.assignSessionIdArgs), "assignSessionIdArgs must hold {sessionId} exactly once");
  assert.notEqual(r.assignSessionIdArgs[0], "{sessionId}", "assignSessionIdArgs must start with an option");
  assert.equal(r.args[0], "--session", "resume by id uses OMP's --session <id>");
  assert.equal(r.assignSessionIdArgs[0], "--session-id", "assignment uses OMP's --session-id <uuid>");
  // {sessionId} appears nowhere else in the manifest.
  const blob = JSON.stringify(manifest).split("{sessionId}").length - 1;
  assert.equal(blob, 2, "{sessionId} must appear exactly twice (args + assignSessionIdArgs)");
});

test("the skill is declared and its path exists", () => {
  const skill = manifest.contributes.skills[0];
  assert.equal(skill.id, "operating-omp");
  assert.ok(readFileSync(new URL(`../${skill.path.replace(/^\.\//, "")}`, import.meta.url)).length > 0);
});

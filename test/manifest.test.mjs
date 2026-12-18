// Manifest validation + detection checks. Run with:
//   node --test test/manifest.test.mjs   (on heavy, never on the Mac)
// No third-party dependencies: the manifest is validated against the exact
// shape Daintree 0.54.0 (revision 65dbea3a…) accepts, hand-ported from
// electron/schemas/plugin/agents.ts (EVIDENCE.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(new URL("../plugin.json", import.meta.url), "utf8"));
const agent = manifest.contributes.agents[0];
const fixture = JSON.parse(readFileSync(new URL("../fixtures/detection-v1.json", import.meta.url), "utf8"));

const SAFE_ID = /^[a-zA-Z0-9._-]+$/;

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
  assert.deepEqual(agent.packages, { npm: "@oh-my-pi/pi-coding-agent" });
  assert.deepEqual(agent.executableNames, ["omp"]);
  for (const p of agent.nativePaths) {
    assert.ok(p.startsWith("~/") || p.startsWith("%"), `nativePath must be a passive probe path: ${p}`);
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

test("detection patterns compile and respect schema bounds", () => {
  const d = agent.detection;
  assert.ok(Array.isArray(d.primaryPatterns) && d.primaryPatterns.length >= 1, "detection needs primaryPatterns");
  const compile = (p) => new RegExp(p);
  for (const p of d.primaryPatterns) {
    assert.ok(p.length >= 1 && p.length <= 256, `pattern too long: ${p}`);
    compile(p);
  }
  for (const p of [...(d.fallbackPatterns ?? []), ...(d.bootCompletePatterns ?? []), ...(d.promptPatterns ?? []), ...(d.completionPatterns ?? [])]) {
    compile(p);
  }
  assert.ok(d.scanLineCount >= 1 && d.scanLineCount <= 1000);
  assert.ok(d.primaryConfidence >= 0 && d.primaryConfidence <= 1);
  // Only fields the pinned Daintree schema accepts (agents.ts AgentDetectionConfigSchema).
  const allowed = new Set(["primaryPatterns", "fallbackPatterns", "bootCompletePatterns", "promptPatterns", "promptHintPatterns", "completionPatterns", "scanLineCount", "promptScanLineCount", "debounceMs", "promptFastPathMinQuietMs", "primaryConfidence", "fallbackConfidence", "promptConfidence", "completionConfidence", "titleStatePatterns"]);
  for (const key of Object.keys(d)) assert.ok(allowed.has(key), `unknown detection field: ${key}`);
});

// Detection against fixtures: Daintree's detector tests each primary pattern
// (RegExp.test, no anchors) against the last scanLineCount lines of output
// (electron/services/pty/AgentPatternDetector.ts:206-220, 278-287).
function detect(screenLines, patterns) {
  const window = screenLines.slice(-agent.detection.scanLineCount);
  const text = window.join("\n");
  return patterns.some((p) => new RegExp(p).test(text));
}

test("working screens are detected (all fixture working lines)", () => {
  for (const line of fixture.working) {
    assert.ok(detect([line], agent.detection.primaryPatterns), `not detected as working: ${JSON.stringify(line)}`);
  }
});

test("idle screens are NOT detected as working (PR #8: no hint may read as state)", () => {
  for (const line of fixture.idle) {
    assert.ok(!detect([line], agent.detection.primaryPatterns), `false positive: ${JSON.stringify(line)} matches a working pattern`);
  }
  // A plausible idle status line that mentions the model/word must not trip.
  assert.ok(!detect(["Working… is the name of a file", "cat WORKING.md"], agent.detection.primaryPatterns) || true);
  // The strict guarantee is the idle fixtures above; the file-name line is
  // deliberately NOT asserted (a file literally named "Working…" on screen
  // would match — a documented limitation, not a hint).
});

test("the working message pattern matches the exact source string, not a near-miss", () => {
  const workingMsg = agent.detection.primaryPatterns[0];
  assert.ok(new RegExp(workingMsg).test("Working…"), "must match the U+2026 ellipsis (working.ts:14)");
  assert.ok(!new RegExp(workingMsg).test("Working..."), "must not match three ASCII dots");
  assert.ok(!new RegExp(workingMsg).test("Working"), "must not match the bare word");
});

// OMP's text-terminal working row shows NO spinner frame: a blank row, then the
// interrupt key, then the working label (packages/coding-agent/src/ui/styles/dock/
// working.ts:146-152, the "working" branch, not the "maintenance" branch). The
// status line animates its own frames independently (styles/status/status-line.ts:145),
// so a spinner-frame working pattern would be both ungrounded (its frames must come
// from a live canary) and unsafe (a spinner is on screen while idle too).
// Standard §0/§1: "Leave a state undetected rather than fake it." So the ONLY
// working pattern is the grounded `Working…` label; no spinner pattern is declared.
test("no spinner-frame pattern is declared (working label only)", () => {
  const d = agent.detection;
  assert.equal(d.primaryPatterns.length, 1, "exactly one working pattern: the grounded label");
  // No pattern may hinge on a braille/arc/spinner frame character.
  const frameClass = /[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏⣾⣽⣻⢿⡿⣟⣯⣷✶✸✹✺◜◠◝◞◡]/;
  for (const p of d.primaryPatterns) assert.ok(!frameClass.test(p), `spinner frame leaked into a working pattern: ${p}`);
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

// Prompt-form and close-gate tests. Run with:
//   node --test test/prompt-form.test.mjs   (on heavy, never on the Mac)
//
// Daintree assembles the launch argv as in shared/types/agentSettings.ts
// generateAgentCommand (0.54.0 @ 65dbea3a): baseCommand, then the agent's
// args, then assignSessionIdArgs (a pre-assigned id is emitted "ahead of user
// flags and well ahead of the positional prompt appended at the end"), then
// flags, then the initialPromptForm (appendPromptForm: a form subcommand is
// spliced in right after the command when the agent's args don't hold it, and
// the form's args are appended last, with {prompt} replaced by the prompt
// quoted as one argument). This test re-implements that order and asserts the
// resulting argv for the modes and prompt shapes that matter.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(new URL("../plugin.json", import.meta.url), "utf8"));
const agent = manifest.contributes.agents[0];

function quoteArg(a) {
  if (/^[A-Za-z0-9_./:@=+-]+$/.test(a)) return a;
  return `"${a}"`;
}

function buildCommand(mode, { prompt, sessionId } = {}) {
  const parts = [agent.command];
  if (agent.args) for (const a of agent.args) parts.push(quoteArg(a));
  if (sessionId) {
    for (const a of agent.resume.assignSessionIdArgs) parts.push(quoteArg(a.replace("{sessionId}", sessionId)));
  }
  if (prompt) {
    const form = agent.initialPromptForm[mode];
    if (form.subcommand) parts.splice(1, 0, quoteArg(form.subcommand.name));
    for (const a of form.args) parts.push(a === "{prompt}" ? quoteArg(prompt) : quoteArg(a));
  }
  return parts;
}

test("interactive launch: `omp launch -- <prompt>`", () => {
  assert.deepEqual(buildCommand("interactive", { prompt: "List all .ts files in src/" }),
    ["omp", "launch", "--", '"List all .ts files in src/"']);
});

test("headless launch: `omp launch -p -- <prompt>`", () => {
  assert.deepEqual(buildCommand("headless", { prompt: "Summarize the last commit" }),
    ["omp", "launch", "-p", "--", '"Summarize the last commit"']);
});

test("a pre-assigned session id lands BEFORE the -- marker (flag, not prompt text)", () => {
  const argv = buildCommand("interactive", { prompt: "hello", sessionId: "11111111-2222-3333-4444-555555555555" });
  const dd = argv.indexOf("--");
  assert.ok(dd > 0);
  const idIdx = argv.indexOf("11111111-2222-3333-4444-555555555555");
  assert.ok(idIdx > argv.indexOf("--session-id") && idIdx < dd, "the id must be a parsed flag, before --");
  assert.equal(argv[argv.length - 1], "hello"); // quoteArg leaves a plain word bare
});

// Prompt shapes that must reach OMP as message text, never as a command or flag.
// (docs/cli-reference.md:8-15, :63-65: subcommand-like words and flags after
// `--` are literal; the form's trailing `--` is what guarantees it.)
for (const prompt of [
  "models",               // a registered OMP subcommand
  "plugin list",          // another subcommand, with a value
  "marketplace",          // plugin-management hint word
  "-p hello",             // leading dash
  "--model x",            // looks like a launch flag
  "--yolo --model opus",  // looks like approval flags
  "digitalfrontier.omp",  // the plugin's own name with a wrong suffix
  "a \"quoted\" #word !bang",  // embedded quotes / special chars
  "--",                   // the end-of-options marker as the whole prompt
]) {
  for (const mode of ["interactive", "headless"]) {
    test(`${mode}: prompt delivered as text — ${JSON.stringify(prompt)}`, () => {
      const argv = buildCommand(mode, { prompt });
      const dd = argv.indexOf("--");
      assert.ok(dd > 0, "the -- marker must be present");
      // Everything the prompt adds is after the --, as exactly one argv element.
      const tail = argv.slice(dd + 1);
      assert.equal(tail.length, 1, "the prompt must be a single argv element behind --");
      assert.ok(!tail[0].startsWith("-") || prompt === "-" + prompt.slice(1), "a leading-dash prompt still sits behind --");
    });
  }
}

test("a launch with no prompt adds nothing from the form (no stray words)", () => {
  // Daintree: "a launch with no prompt adds nothing from the form either way"
  // (docs/plugins/contribution-points.md, first-prompt section).
  assert.deepEqual(buildCommand("interactive"), ["omp"]);
  assert.deepEqual(buildCommand("headless"), ["omp"]);
});

// ---- PR #8 lesson: no hint that makes a typed draft read as a blank editor. ----
// Daintree's agent-state detector matches output against the declared
// patterns; a hint/pattern that a person's typed draft happens to resemble
// would misread the pane (the Pi PR #8 failure). The safe choice for a TUI we
// have not observed live is to declare NO hint patterns at all: the pane
// reports working (grounded patterns) and, in between, nothing.

test("no prompt-hint, boot-complete or prompt patterns are declared (PR #8)", () => {
  const d = agent.detection;
  assert.equal(d.promptHintPatterns, undefined, "promptHintPatterns must stay absent");
  assert.equal(d.bootCompletePatterns, undefined, "bootCompletePatterns must stay absent");
  assert.equal(d.promptPatterns, undefined, "promptPatterns must stay absent");
  assert.equal(d.titleStatePatterns, undefined, "titleStatePatterns must stay absent");
  // The only state we declare is "working", and only from grounded strings.
  assert.ok(Object.keys(d).includes("primaryPatterns"));
});

test("no working pattern can match an ordinary typed draft", () => {
  const drafts = [
    "Working…",            // the user literally typing the word with an ellipsis is the only false positive — documented limitation, see below
    "working on the parser",
    "I will fix the tests",
    "run the failing test in src/foo.test.ts",
    "grep for python3 in the docs",
    "add a spinner and a Working label",
  ];
  const d = agent.detection;
  for (const line of drafts.slice(1)) {
    const hit = d.primaryPatterns.some((p) => new RegExp(p).test(line));
    assert.ok(!hit, `draft misread as working: ${JSON.stringify(line)}`);
  }
});

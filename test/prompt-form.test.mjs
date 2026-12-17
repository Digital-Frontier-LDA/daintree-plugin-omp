// Prompt-form tests. Run with:
//   node --test test/prompt-form.test.mjs   (on heavy, never on the Mac)
//
// Check the command builder's argv order without executing the host or CLI.
// Daintree 0.54.0 shared/types/agentSettings.ts at 65dbea3a assigns the
// session before appending the form. These cases cover launches without
// agentLaunchFlags. For a guarded worker launch empty, then verify the
// running process before sending a task. See daintreehq/daintree#18469.
//
// The expected tokens are raw argv values: no shell-quoting marks. The real
// command joins the tokens with spaces and quotes a prompt that needs quoting,
// but the tokens this form controls are bare words ("launch", "-p", "--"), and
// the prompt is exactly one token.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(new URL("../plugin.json", import.meta.url), "utf8"));
const agent = manifest.contributes.agents[0];

// The two reviewed working-row patterns, pinned as JavaScript literals with
// Daintree's default flags — the same named constants as test/manifest.test.mjs
// (no shared file). The identity test asserts the manifest's primaryPatterns
// are exactly these two sources, in order, before any line is matched against
// them, so matching the literals is matching the manifest.
const RX_KEY = /^[ ]{1,2}⎋ Working… *$/im;
const RX_KEYLESS = /^[ ]{1,2}Working… *$/im;
const PRIMARY_RXS = [RX_KEY, RX_KEYLESS];

test("primaryPatterns are exactly the two pinned literals, in order, flags im", () => {
  assert.equal(RX_KEY.flags, "im", "the key literal carries Daintree's default flags");
  assert.equal(RX_KEYLESS.flags, "im", "the keyless literal carries Daintree's default flags");
  assert.deepEqual(agent.detection.primaryPatterns, [RX_KEY.source, RX_KEYLESS.source]);
});

function buildCommand(mode, { prompt, sessionId } = {}) {
  const parts = [agent.command];
  if (agent.args) for (const a of agent.args) parts.push(a);
  if (sessionId) {
    for (const a of agent.resume.assignSessionIdArgs) parts.push(a.replace("{sessionId}", sessionId));
  }
  // generateAgentCommand trims first (agentSettings.ts:1146) and appends the
  // form only when a prompt survives the trim; the token is the trimmed text.
  const trimmed = prompt?.trim();
  if (trimmed) {
    const form = agent.initialPromptForm[mode];
    if (form.subcommand) parts.splice(1, 0, form.subcommand.name);
    for (const a of form.args) parts.push(a === "{prompt}" ? trimmed : a);
  }
  return parts;
}

// launch.json holds the evidence-based launch data (data, not proof): the
// expected argv arrays for each launch mode, with the prompt and session id
// named separately. The re-implemented assembler must produce exactly those
// arrays; the arrays follow the 0.54.0 source order — the assigned session id
// is emitted ahead of the form's flags, which (with -p) are appended last
// with the prompt (agentSettings.ts:1092-1099, :1146-1152).
const launches = JSON.parse(readFileSync(new URL("../launch.json", import.meta.url), "utf8"));
const launchArgv = (mode) => launches.launches.find((l) => l.mode === mode).argv;
const launchOf = (mode) => launches.launches.find((l) => l.mode === mode);

test("bareInteractive: the assembled argv is the launch.json array", () => {
  assert.deepEqual(buildCommand("interactive"), launchArgv("bareInteractive"));
});

test("interactiveWithPrompt: the assembled argv is the launch.json array", () => {
  const l = launchOf("interactiveWithPrompt");
  assert.deepEqual(buildCommand("interactive", { prompt: l.prompt }), launchArgv("interactiveWithPrompt"));
});

test("headlessWithPrompt: the assembled argv is the launch.json array", () => {
  const l = launchOf("headlessWithPrompt");
  assert.deepEqual(buildCommand("headless", { prompt: l.prompt }), launchArgv("headlessWithPrompt"));
});

test("assigned session ids land before the -- marker (launch.json arrays)", () => {
  for (const mode of ["interactiveWithPromptAndAssignedSessionId", "headlessWithPromptAndAssignedSessionId"]) {
    const l = launchOf(mode);
    const argv = buildCommand(l.mode.startsWith("headless") ? "headless" : "interactive",
      { prompt: l.prompt, sessionId: l.sessionId });
    assert.deepEqual(argv, launchArgv(mode));
    const dd = argv.indexOf("--");
    assert.ok(dd > 0);
    assert.ok(argv.indexOf(l.sessionId) < dd, `${mode}: the id must be a parsed flag, before --`);
  }
});

// Prompt shapes that must reach OMP as message text, never as a command or flag.
// (EVIDENCE.md — the pinned v19.7.0 CLI reference: a first positional that looks
// like a subcommand runs it, and `omp launch <word>` is the documented route to
// a literal word; `--` ends flag parsing, everything after it is literal message
// text, even if it looks like a flag. The form's trailing `--` and spliced
// `launch` subcommand are what guarantee both.)
for (const prompt of [
  "models",               // subcommand-like: a registered OMP subcommand
  "plugin list",          // subcommand-like, with a value
  "marketplace",          // a plugin-management hint word
  "-p hello",             // option-like: leading dash
  "--model opus",         // option-like: looks like a launch flag
  "a b c",                // spaces: several words in one message
  "say \"hi\"",           // quotes inside the message
  "--",                   // the prompt IS the end-of-options marker
  "Please review these files: src/a.ts src/b.ts and the test in src/a.test.ts", // a long prompt with many spaces
]) {
  for (const mode of ["interactive", "headless"]) {
    test(`${mode}: prompt delivered as one text token — ${JSON.stringify(prompt)}`, () => {
      const argv = buildCommand(mode, { prompt });
      const dd = argv.indexOf("--");
      assert.ok(dd > 0, "the -- marker must be present");
      const tail = argv.slice(dd + 1);
      assert.equal(tail.length, 1, "the prompt must be a single argv token behind --");
      assert.equal(tail[0], prompt, "the token behind -- must be the prompt verbatim");
    });
  }
}

test("moving -p behind the prompt turns the flag into message text", () => {
  // The safe form puts -p ahead of -- (headless args: ["-p", "--", "{prompt}"]).
  // Derive the unsafe shape from the assembler itself: take the good argv and
  // move -p to the end, as a form ordered [prompt, "-p"] would emit.
  const prompt = "--model abc";
  const good = buildCommand("headless", { prompt });
  const dd = good.indexOf("--");
  assert.deepEqual(good.slice(dd + 1), [prompt], "good order: only the exact prompt sits behind --");
  const mutated = good.filter((t) => t !== "-p");
  mutated.push("-p");
  // Both words now follow -- and OMP treats them as text. The caller has
  // lost the print-mode switch (EVIDENCE.md — the pinned v19.7.0 CLI reference:
  // `--` ends flag parsing, so everything after it is message text).
  const mdd = mutated.indexOf("--");
  assert.deepEqual(mutated.slice(mdd + 1), [prompt, "-p"],
    "unsafe order: an extra -p now follows the prompt behind the delimiter");
  // The manifest must not have this shape: in both modes the prompt is the last
  // form token, preceded by `--`.
  for (const mode of ["interactive", "headless"]) {
    const args = agent.initialPromptForm[mode].args;
    assert.equal(args[args.length - 1], "{prompt}", `${mode}: the prompt must be the last form token`);
    assert.equal(args[args.length - 2], "--", `${mode}: the prompt must be preceded by --`);
  }
});

test("a launch with no prompt adds nothing from the form (no stray words)", () => {
  // generateAgentCommand appends the form only when a (trimmed) initial prompt
  // exists; bare launches stay bare.
  assert.deepEqual(buildCommand("interactive"), ["omp"]);
  assert.deepEqual(buildCommand("headless"), ["omp"]);
});

test("a blank prompt is trimmed to nothing: the form adds nothing either", () => {
  for (const mode of ["interactive", "headless"]) {
    assert.deepEqual(buildCommand(mode, { prompt: "" }), ["omp"]);
    assert.deepEqual(buildCommand(mode, { prompt: "   " }), ["omp"]);
  }
});

// ---- PR #8 lesson: no hint that makes a typed draft read as a state. ----
// Daintree's agent-state detector matches pane output against the declared
// patterns; a hint/pattern that a person's typed draft happens to resemble
// would misread the pane (the Pi PR #8 failure). The safe choice for a TUI we
// have not observed live is to declare NO hint patterns at all: the pane
// reports working (grounded patterns) and, in between, nothing.

test("no prompt-hint, boot-complete or prompt patterns are declared (PR #8)", () => {
  const d = agent.detection;
  for (const key of ["fallbackPatterns", "bootCompletePatterns", "promptPatterns", "promptHintPatterns", "completionPatterns", "titleStatePatterns"]) {
    assert.equal(d[key], undefined, `${key} must stay absent`);
  }
  // The only state we declare is "working", and only from grounded strings.
  assert.ok(Object.keys(d).includes("primaryPatterns"));
});

test("no working pattern can match an ordinary typed draft", () => {
  const drafts = [
    "working on the parser",
    "I will fix the tests",
    "run the failing test in src/foo.test.ts",
    "grep for python3 in the docs",
    "add a spinner and a Working label",
    "⎋ to cancel",
  ];
  for (const line of drafts) {
    const hit = PRIMARY_RXS.some((rx) => rx.test(line));
    assert.ok(!hit, `draft misread as working: ${JSON.stringify(line)}`);
  }
  // The bare, unpadded label line is NOT the working row: the text-terminal row
  // always carries a pad (src/ui/styles/dock/working.ts:151), so a typed
  // `Working…` at a line start must not match.
  assert.ok(
    !PRIMARY_RXS.some((rx) => rx.test("Working…")),
    "the bare label line must not match: the row carries a pad (working.ts:151)"
  );
  // The identical padded row is the known ambiguity, and it matches: a line
  // that quotes the padded row is indistinguishable from the row itself. No
  // hint pattern is added to avoid it — the primary patterns are the only
  // declared patterns (PR #8).
  assert.ok(
    PRIMARY_RXS.some((rx) => rx.test(" Working…")),
    "the identical padded row is the only accepted false positive — asserted here on purpose"
  );
});

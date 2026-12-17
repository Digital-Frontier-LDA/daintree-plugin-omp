// Scope tests for the worker guard's syntax-check exemption: the
// exemption attaches to the FIRST non-assignment word of a segment only
// — a recognized shell (bash, sh, zsh, dash or ksh) whose only option
// is exactly -n, -nx or -xn, followed by one ordinary, non-option,
// static filename. Other recognized shell forms are refused.
//
// Run with: node --test test/option-scope.test.mjs
//
// Pure in-process: every command is an inert synthetic string passed to
// the policy, never executed.

import { test } from "node:test";
import assert from "node:assert/strict";

import { judgeToolCall, REASONS } from "../guard/policy.mjs";

const FILE = "demo-tests.sh";
const SHELLS = ["bash", "sh", "zsh", "dash", "ksh"];
const SYN = ["-n", "-nx", "-xn"];
const NON_SHELL_WRAPPERS = [
  "env", "exec", "xargs", "nohup", "time", "command",
  "builtin", "source", ".", "sudo", "nice", "timeout",
];

// [expect, command] — expect: "allow" | "refuse".
const ROWS = [];
for (const shell of SHELLS) {
  for (const opt of SYN) {
    ROWS.push(["allow", `${shell} ${opt} ${FILE}`]);        // the exemption
    ROWS.push(["allow", `FOO=1 ${shell} ${opt} ${FILE}`]);  // leading assignment
    ROWS.push(["refuse", `env ${shell} ${opt} ${FILE}`]);   // wrapper in front
  }
}
for (const wrap of NON_SHELL_WRAPPERS) {
  for (const opt of SYN) {
    ROWS.push(["refuse", `${wrap} ${opt} ${FILE}`]);        // other wrapper's options
  }
}
ROWS.push(
  ["refuse", `bash -n ${FILE} extra`],     // extra argument after the file
  ["refuse", `bash -n -x ${FILE}`],        // extra flags
  ["refuse", `bash -nn ${FILE}`],          // near-miss option word
  ["refuse", `bash -n d?-tests.sh`],       // ? glob, file still ends in -tests.sh
  ["refuse", `bash -n ${FILE}; ${FILE}`],  // following segment that is only the file
  ["allow", `cat ${FILE}`],                // reading that file
  ["allow", "ls -la"],                     // reading a plain file
);

for (const [expect, command] of ROWS) {
  test(`${command}`, () => {
    const v = judgeToolCall("bash", { command });
    assert.equal(v.allow, expect === "allow", command);
    if (expect === "refuse") assert.equal(v.reason, REASONS.execute, command);
    else assert.equal(v.reason, undefined, command);
  });
}

// Second table: every wrapper — shell, NON_SHELL_WRAPPER or eval — in
// front of an ordinary file, bare or path-qualified (the path qualifies
// the WRAPPER word, never the file), plus the reader commands. Same inert
// synthetic strings; names carry a "scope2:" prefix so they stay distinct
// from the first table's.
const F2 = "notes.txt";
const READERS = ["cat", "grep", "head", "ls", "rg", "wc"];
const ROWS2 = [];
for (const w of [...SHELLS, ...NON_SHELL_WRAPPERS, "eval"]) {
  ROWS2.push(["refuse", `${w} ${F2}`]);              // bare wrapper word
  ROWS2.push(["refuse", `/demo/bin/${w} ${F2}`]);    // absolute-qualified wrapper
  ROWS2.push(["refuse", `tools/${w} ${F2}`]);        // relative-qualified wrapper
}
for (const cmd of READERS) {
  ROWS2.push(["allow", `command ${cmd} ${F2}`]);     // reader behind command
  ROWS2.push(["allow", `env ${cmd} ${F2}`]);         // reader behind env
}
ROWS2.push(
  ["allow", "env NAME=value ls"],           // assignment form
  ["allow", "NAME=value ls"],               // leading assignment
  ["refuse", "env"],                        // missing wrapper target
  ["refuse", "env --version"],              // the wrapper's own option
  ["refuse", "env 5 ls"],                   // numeric operand in front of ls
  ["refuse", "env -i ls"],                  // extra option operand in front of ls
  ["refuse", "env sudo ls"],                // nested wrappers
  ["refuse", `/demo/bin/bash -n demo.sh`],  // absolute-qualified shell
  ["refuse", `tools/bash -n demo.sh`],      // relative-qualified shell
  ["refuse", "env NAME=value"],             // env with only assignments
  ["allow", `bash -n /demo/file.sh`],       // absolute file, bare shell
  ["allow", `bash -n tools/file.sh`],       // relative file, bare shell
);

for (const [expect, command] of ROWS2) {
  test(`scope2: ${command}`, () => {
    const v = judgeToolCall("bash", { command });
    assert.equal(v.allow, expect === "allow", command);
    if (expect === "refuse") assert.equal(v.reason, REASONS.execute, command);
    else assert.equal(v.reason, undefined, command);
  });
}

test("option tables keep their cardinality and unique inputs", () => {
  assert.equal(ROWS.length, 88, "ROWS = 5*3*3 + 12*3 + 7");
  assert.equal(ROWS2.length, 78, "ROWS2 = 18*3 + 6*2 + 12");
  const all = new Set([...ROWS, ...ROWS2].map(([_, command]) => command));
  assert.equal(all.size, 166, "command strings unique across both tables");
});

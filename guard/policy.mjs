// Worker guard policy — plain ES module, no dependencies.
//
// Parity contract: every row of guard/cases.tsv, digest-pinned in the
// test suite. The fixture is inert data: it pins the verdicts of this
// prefilter and nothing more.
//
// The judge looks at word shapes, not at what a shell would do. It is a
// prefilter, not a shell parser, and makes no claim of exhaustive shell
// parsing. A segment whose first word contains = is refused outright —
// a leading environment assignment changes the execution context.
// Otherwise it refuses a segment whose first word is an interpreter, a
// test runner, heavy, or a *-tests.sh / *_test.sh / *.py script; the
// first-word list also covers the worker settings' deny words (python,
// python3, pytest, uv run, uv, pip, pip3, heavy, heavy-pool,
// shellcheck).
//
// Addition beyond the fixture: curl and wget are refused, always — no
// host allowlist exists yet.
//
// Wrapper words are unsupported by default. A segment whose first word
// is a recognized wrapper — the bare name, or a path-qualified one such
// as /usr/bin/env, including source, dot and eval — is refused with the
// execute reason; a path-qualified wrapper takes no exception. The one
// exception: a bare supported shell — bash, sh, zsh, dash or ksh — with
// no assignment before it, whose only option is exactly -n, -nx or -xn,
// followed by one ordinary, non-option, static filename: such a call
// asks the shell to parse that one file, so the segment skips judging.
// A nested shell does not take the exception; it is refused by default.
// So is a shell with any other or extra option, or more than one file
// word.
//
// Tools: judged by name; only ALLOWED_TOOLS below are allowed, every
// other tool name (MCP, custom, extension tools) is refused.
// Fail-closed: a missing or non-string tool name, an input that is
// null, an array, or not an object, and an inherited, non-string or
// blank bash command are refused; judgeToolCall turns any thrown error
// into a refusal.
//
// Refusal reasons are the four FIXED, bounded strings in REASONS: they
// never embed the command, the input, a tool name, or an error message.

export const ALLOWED_TOOLS = Object.freeze(["bash", "read", "edit", "write", "grep", "find"]);

export const REASONS = Object.freeze({
  // An execution rule (interpreter, test runner, heavy, or a network
  // fetch: curl/wget) or an unsupported wrapper blocked this command.
  execute:
    "REFUSED by the OMP worker guard: an execution rule or unsupported wrapper blocked this command. Workers do static checks only; the PA runs suites on heavy.",
  // The tool call is malformed: a missing or non-string name, an input
  // that is null, an array, or not an object, or an inherited,
  // non-string or blank bash command.
  badInput: "REFUSED by the OMP worker guard: missing or malformed input",
  // The tool name is not in ALLOWED_TOOLS.
  tool: "REFUSED by the OMP worker guard: this tool is not allowed for workers",
  // Judging or handling threw; fail closed. Never carries the error text.
  error: "REFUSED by the OMP worker guard (error; fail-closed)",
});

// Recognized wrapper basenames: an unrecognized first word is not a
// wrapper — it stays for the ordinary first-word judge below.
const WRAPPERS = new Set([
  "bash", "sh", "zsh", "dash", "ksh", "env", "exec", "xargs", "nohup",
  "time", "command", "builtin", "source", ".", "eval", "sudo", "nice", "timeout",
  "export", "unset", "set", "declare", "typeset", "local", "readonly",
]);
// The syntax-check exemption (above): only the recognized shells may ask
// for it, and only with the exact no-execute option words.
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);
const SYN_OPTS = new Set(["-n", "-nx", "-xn"]);
// An ordinary, non-option, static filename: one word of plain path
// characters — nothing the shell would expand or glob.
const STATIC_FILE = /^[A-Za-z0-9._\/-]+$/;

// First-word refusal list; curl and wget are the guard-only addition.
// python[0-9]* and pip[0-9]* are glob shapes: the base word, a digit,
// then anything.
const BAD_EXACT = new Set([
  "python", "pytest", "py.test", "pip", "uv", "uvx",
  "heavy", "heavy-pool", "shellcheck", "unittest",
  "node", "ruby", "perl", "deno", "bun",
  "curl", "wget",
]);

function badFirst(base) {
  if (BAD_EXACT.has(base)) return true;
  if (base.startsWith("python") && base.length > 6 && /^\d/.test(base.charAt(6))) return true;
  if (base.startsWith("pip") && base.length > 3 && /^\d/.test(base.charAt(3))) return true;
  if (base.endsWith("-tests.sh") || base.endsWith("_test.sh") || base.endsWith(".py")) return true;
  return false;
}

// The string-level judge. judgeBash("") allows: an empty string executes
// nothing. The TOOL level (judgeToolCall) is stricter for bash: the
// command must be an own, non-blank (after trim) string.
export function judgeBash(command) {
  if (typeof command !== "string") return { allow: false, reason: REASONS.badInput };
  if (command === "") return { allow: true };

  // Command substitution is refused outright, before any rewrite. A backtick
  // or a $( opener in the raw command is refused in any form — complete or
  // incomplete, quoted or not — because a prefilter never hands a shell its
  // own substitution, so no such sequence is ever judged at all.
  if (command.includes("`") || command.includes("$(")) {
    return { allow: false, reason: REASONS.execute };
  }

  // Quotes become spaces (so `bash -c "python3 x"` exposes python3); then
  // every separator / subshell opener becomes a newline: one segment per line.
  // (&& and || must match before single & and |.)
  const flat = command
    .replace(/["']/g, " ")
    .replace(/&&|\|\||[;|(){}&]/g, "\n");

  for (const seg of flat.split("\n")) {
    // Like bash `set -f; set -- $seg`: split on spaces/tabs, drop empty words.
    const words = seg.split(/[ \t]+/).filter((w) => w.length > 0);
    if (words.length === 0) continue;

    // The first word decides. A first word containing = is refused
    // outright — a leading environment assignment changes the execution
    // context, so no leading assignment is ever skipped.
    if (words[0].includes("=")) {
      return { allow: false, reason: REASONS.execute };
    }

    const first = words[0];
    const w = first.slice(first.lastIndexOf("/") + 1); // basename
    if (WRAPPERS.has(w)) {
      if (first !== w) {
        return { allow: false, reason: REASONS.execute }; // path-qualified wrapper
      }
      // The only exemption in this branch: a bare supported shell, with
      // no assignment before it, whose only option is exactly -n, -nx
      // or -xn, followed by one ordinary static filename — it parses
      // that one file. A nested shell never reaches this shape.
      if (
        SHELLS.has(w) &&
        words.length === 3 &&
        SYN_OPTS.has(words[1]) &&
        !words[2].startsWith("-") &&
        STATIC_FILE.test(words[2])
      ) {
        continue; // a bare shell that parses one file — a static check
      }
      return { allow: false, reason: REASONS.execute }; // wrapper: unsupported
    }

    // Direct command: judge its first word by basename.
    if (badFirst(w)) {
      return { allow: false, reason: REASONS.execute };
    }
  }
  return { allow: true };
}

export function judgeToolCall(toolName, input) {
  try {
    // Never coerce: String(["read"]) === "read" would turn a non-primitive
    // name into an allowlisted one. Non-string and missing names are
    // malformed, full stop.
    if (typeof toolName !== "string") return { allow: false, reason: REASONS.badInput };
    // input must be a plain object: null is malformed, every array is
    // malformed, and every other value (string, number, boolean, function,
    // symbol, undefined) is malformed — for every tool.
    if (input === null || Array.isArray(input) || typeof input !== "object") return { allow: false, reason: REASONS.badInput };
    if (toolName === "bash") {
      // The command must be an OWN string and non-blank: an inherited
      // (prototype) command and a blank command are rejected, not judged.
      if (input === null || !Object.hasOwn(input, "command")) {
        return { allow: false, reason: REASONS.badInput };
      }
      const command = input.command;
      if (typeof command !== "string" || command.trim() === "") {
        return { allow: false, reason: REASONS.badInput };
      }
      return judgeBash(command);
    }
    if (ALLOWED_TOOLS.includes(toolName)) return { allow: true };
    return { allow: false, reason: REASONS.tool };
  } catch {
    // Fail closed: any thrown error becomes a refusal, with the fixed reason.
    return { allow: false, reason: REASONS.error };
  }
}

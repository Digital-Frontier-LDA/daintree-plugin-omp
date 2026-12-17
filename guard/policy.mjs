// Worker guard policy — plain ES module, no dependencies.
//
// Parity contract: every row of guard/cases.tsv, digest-pinned in the
// test suite. The fixture is inert data: it pins the verdicts of this
// prefilter and nothing more.
//
// The judge looks at word shapes, not at what a shell would do. It is a
// prefilter, not a shell parser, and makes no claim of exhaustive shell
// parsing. It refuses a command segment whose first word — after
// stripping ordinary leading assignments — is an interpreter, a test
// runner, heavy, or a *-tests.sh / *_test.sh / *.py script; the
// first-word list also covers the worker settings' deny words (python,
// python3, pytest, uv run, uv, pip, pip3, heavy, heavy-pool,
// shellcheck).
//
// Addition beyond the fixture: curl and wget are refused, always — no
// host allowlist exists yet.
//
// Wrapper words are unsupported by default. A segment whose first word
// (after ordinary leading assignments) is a recognized wrapper — the
// bare name, or a path-qualified one such as /usr/bin/env or /opt/
// homebrew/bin/python3, including source, dot and eval — is refused
// with the execute reason; a path-qualified wrapper takes no exception.
// Two narrow exceptions only:
//   1. a bare supported shell — bash, sh, zsh, dash or ksh — whose only
//      option is exactly -n, -nx or -xn, followed by one ordinary,
//      non-option, static filename: such a call asks the shell to parse
//      that one file, so the segment skips judging. A nested shell does
//      not take the exemption; it is refused by default.
//   2. bare command or env — with no options — directly in front of an
//      ordinary, non-wrapper, non-script first word that is exactly one
//      of cat, grep, head, ls, rg, wc. Only env may have ordinary
//      assignments between it and that word.
// An absent, flag-like, dynamic or ambiguous target behind a wrapper is
// refused; so is a shell with any other or extra option, or more than
// one file word.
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
]);
// The syntax-check exemption (above): only the recognized shells may ask
// for it, and only with the exact no-execute option words.
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);
const SYN_OPTS = new Set(["-n", "-nx", "-xn"]);
// An ordinary, non-option, static filename: one word of plain path
// characters — nothing the shell would expand or glob.
const STATIC_FILE = /^[A-Za-z0-9._\/-]+$/;
// Ordinary leading assignments: shell identifier names only, so only
// `NAME=...` and `NAME=` count; `name.x=`, `9NAME=` and `=value` are not
// assignments.
const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/;
// Pass-throughs: the only bare words the guarded first words pass to.
const PASSTHROUGH = new Set(["cat", "grep", "head", "ls", "rg", "wc"]);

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

  // Quotes become spaces (so `bash -c "python3 x"` exposes python3); then
  // every command-substitution opener becomes a newline, then every
  // separator / subshell opener becomes a newline: one segment per line.
  // (&& and || must match before single & and |.)
  const flat = command
    .replace(/["'`]/g, " ")
    .replace(/\$\(/g, "\n")
    .replace(/&&|\|\||[;|(){}&]/g, "\n");

  for (const seg of flat.split("\n")) {
    // Like bash `set -f; set -- $seg`: split on spaces/tabs, drop empty words.
    const words = seg.split(/[ \t]+/).filter((w) => w.length > 0);
    if (words.length === 0) continue;

    // Skip only ordinary leading assignments — shell identifier names
    // (NAME=..., NAME=). The FIRST non-assignment word then decides:
    //   - a recognized wrapper (the bare name or an absolute path,
    //     including source, dot and eval) is unsupported by default and
    //     is refused with the execute reason — the segment ends here;
    //   - a bare supported shell, whose only option is exactly -n, -nx
    //     or -xn, followed by one ordinary, non-option, static
    //     filename, keeps its current exemption: it parses that one
    //     file;
    //   - bare command or env with no options, directly in front of an
    //     ordinary, non-wrapper, non-script first word that is exactly
    //     one of cat, grep, head, ls, rg, wc, is allowed — only env may
    //     have ordinary assignments between it and that word;
    //   - anything else: judge the first word as a direct command, as
    //     before (badFirst on the basename).
    let i = 0;
    while (i < words.length && ASSIGN.test(words[i])) { i += 1; }
    if (i >= words.length) continue;  // assignments only: nothing to judge

    const first = words[i];
    const w = first.slice(first.lastIndexOf("/") + 1); // basename
    if (WRAPPERS.has(w)) {
      if (first !== w) {
        return { allow: false, reason: REASONS.execute }; // path-qualified wrapper
      }
      // The exact shape of the syntax-check exemption, first word only.
      // A nested shell (env in front of the shell, any other wrapper
      // in front) never reaches here — it is refused by default.
      if (
        SHELLS.has(w) &&
        i + 3 === words.length &&
        SYN_OPTS.has(words[i + 1]) &&
        !words[i + 2].startsWith("-") &&
        STATIC_FILE.test(words[i + 2])
      ) {
        continue; // a bare shell that parses one file — a static check
      }
      // The pass-throughs: bare, no options, an ordinary direct target.
      if (w === "command" || w === "env") {
        let j = i + 1;
        if (w === "env") {
          while (j < words.length && ASSIGN.test(words[j])) { j += 1; }
        }
        if (j < words.length && PASSTHROUGH.has(words[j])) {
          continue; // a bare pass-through in front of an ordinary word
        }
      }
      return { allow: false, reason: REASONS.execute }; // wrapper: unsupported
    }

    // Direct command: judge its first word by basename, as before.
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

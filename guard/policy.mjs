// OMP worker guard policy — plain ES module, no dependencies.
//
// Exact port of the Pi worker guard policy (digitalfrontier.pi PR #9,
// guard/policy.mjs), which is itself an exact port of the fleet hook
// ~/.daintree/ga-shared/policy/no-interpreter-hook.sh (sha256
// 1da32ec5c893559aff1fd3f675bc6f20ec3684c24d5ac9a362a503c3e943e099).
// The parity contract is every row of guard/cases.tsv (digest-pinned in the
// test suite).
//
// It refuses EXECUTING an interpreter, a test runner, heavy, or a
// *-tests.sh / *_test.sh / *.py script. READING is allowed: only the FIRST
// word of each command segment is judged, after stripping env assignments
// and wrappers. The 10 deny rules of
// ~/.daintree/ga-shared/policy/qwen-worker-settings.json (sha256
// 90c70ea467bdc57be7b4f688604ab693eaeecb6a8c62b2d4122dabc093c79ea1)
// (python, python3, pytest, uv run, uv, pip, pip3, heavy, heavy-pool,
// shellcheck) are covered by the same first-word rules.
//
// Addition beyond the hook (guard-only, kept from the Pi guard): curl and
// wget are refused, always — no host allowlist exists yet.
//
// Tools: judged by name; only ALLOWED_TOOLS below are allowed, every other
// tool name (MCP, custom, extension tools) is refused.
// Fail-closed: a missing or non-string tool name, an input that is null, an
// array, or not an object, and an inherited, non-string or blank bash
// command are refused; judgeToolCall turns any thrown error into a refusal.
//
// Refusal reasons are the four FIXED, bounded strings in REASONS: they
// never embed the command, the input, a tool name, or an error message.

export const ALLOWED_TOOLS = Object.freeze(["bash", "read", "edit", "write", "grep", "find"]);

export const REASONS = Object.freeze({
  // The command would EXECUTE an interpreter, test runner, heavy, or a
  // network fetch (curl/wget).
  execute:
    "REFUSED by the OMP worker guard: this command would EXECUTE an interpreter, test runner, heavy or a network fetch on this Mac. Workers do static checks only; the PA runs suites on heavy.",
  // The tool call is malformed: a missing or non-string name, an input
  // that is null, an array, or not an object, or an inherited,
  // non-string or blank bash command.
  badInput: "REFUSED by the OMP worker guard: missing or malformed input",
  // The tool name is not in ALLOWED_TOOLS.
  tool: "REFUSED by the OMP worker guard: this tool is not allowed for workers",
  // Judging or handling threw; fail closed. Never carries the error text.
  error: "REFUSED by the OMP worker guard (error; fail-closed)",
});

// Leading words stripped before judging, exactly the hook's wrapper list.
const WRAPPERS = new Set([
  "bash", "sh", "zsh", "dash", "ksh", "env", "exec", "xargs", "nohup",
  "time", "command", "builtin", "source", ".", "sudo", "nice", "timeout",
]);

// First-word refusal list: the hook's bad_first() cases plus the guard's
// curl/wget addition. python[0-9]* and pip[0-9]* are glob shapes: the base
// word, a digit, then anything.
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
// nothing. The TOOL level (judgeToolCall) is stricter for bash: the command
// must be an own, non-blank (after trim) string.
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

    // Strip leading env assignments and wrappers (+ their dash/digit flags),
    // exactly like the hook's while loop.
    let i = 0;
    let synonly = false;
    while (i < words.length) {
      const w = words[i];
      if (/^[A-Za-z_][^=]*=/.test(w)) { i += 1; continue; }
      if (WRAPPERS.has(w)) {
        i += 1;
        while (i < words.length) {
          const f = words[i];
          if (f === "-n" || f === "-nx" || f === "-xn") { synonly = true; i += 1; }
          else if (f.startsWith("-")) { i += 1; }
          else if (/^[0-9]/.test(f)) { i += 1; }
          else break;
        }
        continue;
      }
      break;
    }
    if (i >= words.length) continue;  // nothing left to judge: allowed
    if (synonly) continue;            // `bash -n f` only parses f: a static check, allowed

    const first = words[i];
    const base = first.slice(first.lastIndexOf("/") + 1); // judge by basename
    if (badFirst(base)) {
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

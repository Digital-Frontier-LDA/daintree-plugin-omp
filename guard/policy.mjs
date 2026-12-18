// OMP worker guard policy — plain ES module, no dependencies.
//
// Exact port of the Pi worker guard policy (digitalfrontier.pi PR #9,
// guard/policy.mjs), which is itself an exact port of the fleet hook
// ~/.daintree/ga-shared/policy/no-interpreter-hook.sh (sha256
// 1da32ec5c893559aff1fd3f675bc6f20ec3684c24d5ac9a362a503c3e943e099).
//
// It refuses EXECUTING an interpreter, a test runner, heavy, a
// *-tests.sh / *_test.sh / *.py script. READING is allowed: only the FIRST
// word of each command segment is judged, after stripping env assignments and
// wrappers. The 10 deny rules of
// ~/.daintree/ga-shared/policy/qwen-worker-settings.json (sha256
// 90c70ea467bdc57be7b4f688604ab693eaeecb6a8c62b2d4122dabc093c79ea1)
// (python, python3, pytest, uv run, uv, pip, pip3, heavy, heavy-pool,
// shellcheck) are covered by the same first-word rules.
//
// Addition beyond the hook (guard-only, kept from the Pi guard): curl and
// wget are refused, always — no host allowlist exists yet.
//
// Tool names: judged per tool; only the tools in ALLOWED_TOOLS (below) are
// allowed, every other tool name (MCP, custom, extension tools) is refused.
// Fail-closed: non-string input is refused; judgeToolCall turns any thrown
// error into a refusal.

export const ALLOWED_TOOLS = ["bash", "read", "edit", "write", "grep", "find"];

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

export function judgeBash(command) {
  if (typeof command !== "string") return { allow: false, reason: "bad input" };
  if (command === "") return { allow: true };

  // Quotes become spaces (so `bash -c "python3 x"` exposes python3); then every
  // command-substitution opener becomes a newline, then every separator /
  // subshell opener becomes a newline: one segment per line.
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
      return {
        allow: false,
        reason:
          "REFUSED by the OMP worker guard (port of ga-shared/policy/no-interpreter-hook.sh 1da32ec5): " +
          `'${first}' would EXECUTE an interpreter, test runner, heavy or a network fetch on this Mac. ` +
          "Workers do static checks only; the PA runs suites on heavy.",
      };
    }
  }
  return { allow: true };
}

export function judgeToolCall(toolName, input) {
  try {
    if (toolName === "bash") return judgeBash(input?.command);
    if (ALLOWED_TOOLS.includes(toolName)) return { allow: true };
    return { allow: false, reason: `tool not allowed for workers: ${toolName}` };
  } catch (e) {
    // Fail closed: any thrown error becomes a refusal.
    return {
      allow: false,
      reason: `REFUSED by the OMP worker guard (error; fail-closed): ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

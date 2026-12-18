// OMP worker guard: fail-closed tool_call gate for Oh My Pi (omp) workers.
//
// Loaded through OMP's own mechanism, the --trusted-extension flag
// (docs/cli-reference.md:171; docs/extension-loading.md "Exact module
// allowlist"):
//
//   omp --trusted-extension ~/.daintree/ga-shared/policy/omp-worker-guard/omp-worker-guard.ts …
//
// --trusted-extension is the fail-closed loading path:
//   - a non-absolute path is a usage error at parse time (exit 2)
//     (packages/coding-agent/src/cli/args.ts:298-299 "requires an absolute path"),
//   - an absolute but missing file throws a plain Error at session setup
//     (packages/coding-agent/src/extensibility/extensions/session-discovery.ts
//     requireTrustedModulePath: "Trusted extension must be an existing module
//     file", :82, reached from main.ts:1790),
//   - any load error makes startup abort
//     (packages/coding-agent/src/main.ts assertTrustedExtensionsLoaded:
//     "Trusted extension failed to load: …", :590-592).
// The missing-file and load-failure Errors are plain Errors (not CliUsageError),
// so they are not the usage exit-2 path; they abort startup with a nonzero exit
// through the CLI's error boundary before any model call.
// So a missing, unreadable or corrupt guard stops omp before any model call.
// Do NOT use --extension/-e for workers: a failed -e load is only logged and
// the session continues unguarded
// (packages/coding-agent/src/sdk.ts "Failed to load extension", no abort).
//
// The policy is guard/policy.mjs (judgeToolCall) — an exact port of the fleet
// hook ~/.daintree/ga-shared/policy/no-interpreter-hook.sh (sha256
// 1da32ec5…) covering the 10 deny rules of qwen-worker-settings.json
// (sha256 90c70ea4…), plus the guard's curl/wget addition. This file only
// wires it into OMP's tool_call event.
//
// Fail-closed behaviour:
//  - Any error thrown by the handler below refuses the tool call.
//  - judgeToolCall itself wraps all judging in try/catch and turns thrown
//    errors into refusals.
//  - Tools outside the policy's allowlist are refused by the policy.

import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { judgeToolCall } from "./policy.mjs";

export default function (pi: ExtensionAPI) {
	pi.on("tool_call", async (event) => {
		try {
			const v = judgeToolCall(String(event.toolName), event.input);
			return v.allow ? undefined : { block: true, reason: v.reason };
		} catch (e) {
			return {
				block: true,
				reason:
					"REFUSED by the OMP worker guard (error; fail-closed): " +
					(e instanceof Error ? e.message : String(e)),
			};
		}
	});
}

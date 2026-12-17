// OMP worker guard, the fail-closed tool_call gate for Oh My Pi (omp)
// workers on the OMP v19.7.0 extension API.
//
// Loading. The launcher must use OMP's trusted-extension path, the path
// required here for this worker.
//
//   omp --trusted-extension <one verified absolute guard path>
//       --df-worker-guard-v1
//
// The launch is all flags with an empty prompt and no startup prompt, and it
// carries no -e, no --extension, no --hook, and no --no-tools.
//
//   - --trusted-extension is a repeatable allowlist of existing absolute
//     module files. On this path the exact trusted external module list
//     replaces ambient discovery and package-root sub-discovery
//     (v19.7.0 docs/cli-reference.md), and it cannot be combined with
//     --extension, -e, or --hook (cli/args.ts:291-293).
//   - Each value must be non-empty, non-flag, and absolute at parse time
//     (cli/args.ts:284-300), and an existing regular file at load time. A
//     missing file, a directory, or a broken symlink is rejected
//     (session-discovery.ts:75-102, which rechecks each path at use).
//   - Any trusted-extension load error aborts startup. main.ts:2393 calls
//     assertTrustedExtensionsLoaded (main.ts:590-594) inside the
//     2365-2399 block, so a missing, unreadable, or corrupt guard stops the
//     launch during startup. No exit code is asserted for that path.
//   - Unrecognized flags and invalid enum values exit 2, checked after the
//     extension flags are recognized (main.ts:2370-2390,
//     main.ts:2397-2399).
//   - Do not use --extension, -e, or --hook for workers. On the non-trusted
//     path, load errors become startup notices and the session continues
//     (main.ts:2394), which is fail-open, and that path also discovers
//     ambient extensions a worker should not have
//     (session-discovery.ts:93-104 binds only the trusted files).
//
// The --df-worker-guard-v1 registration is a LOAD WITNESS ONLY. It is a
// load-time, static artifact. It exists in the argv vocabulary if this file
// was imported by the launcher, that is the extension factory ran and did
// not throw before registerFlag. It does not rule out another extension
// registering the same flag. Ordered flag acceptance proves neither
// the integrity of this file's bytes nor live enforcement in a session, and
// the flag's presence in argv proves nothing about a live session. This
// module makes no claim that the tool_call handler is live. The flag's
// runtime semantics in OMP, namely value propagation, argv re-parse, and
// unknown-flag rejection for an absent registration, are asserted from the
// v19.7.0 source extracts, not proven end-to-end here. The suite tests the
// real callback through a fake extension API, not a real OMP process.
//
// Registration order. The tool_call handler registers first, and the boolean
// extension flag df-worker-guard-v1 registers last, reached only because the
// handler registration above returned. If either registration throws, this
// factory throws, the trusted load fails, and startup aborts.
//
// The policy is policy.mjs (judgeToolCall). An exact port of the fleet hook
// no-interpreter-hook.sh (sha256 1da32ec5…), covering the 10 deny rules of
// qwen-worker-settings.json (sha256 90c70ea4…), plus the guard's curl/wget
// refusal and a strict, frozen tool allowlist. Refusals carry fixed, bounded
// reasons (REASONS in policy.mjs) that never echo the command, the input, a
// tool name, or an error message.
//
// This file only wires the policy into OMP's tool_call event, which fires
// before a tool executes and can block it (v19.7.0
// extensibility/extensions/types.ts:1917-1925). registerFlag uses the
// v19.7.0 signature (types.ts:2406-2414). The handler checks the event type
// and refuses (fail-closed) anything that is not a real tool_call event.

import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { judgeToolCall, REASONS } from "./policy.mjs";

export default function (pi: ExtensionAPI) {
	pi.on("tool_call", async (event) => {
		try {
			if (!event || typeof event !== "object" || event.type !== "tool_call") {
				return { block: true, reason: REASONS.badInput };
			}
			// No coercion: a missing or non-string toolName is malformed
			// input, and it stays out of the allowlist instead of crashing.
			const v = judgeToolCall(event.toolName, event.input);
			return v.allow ? undefined : { block: true, reason: v.reason };
		} catch {
			// Fail closed: any handler error refuses the call. The reason is
			// fixed — an error message could carry command or user text.
			return { block: true, reason: REASONS.error };
		}
	});
	// LAST, and only because the tool_call registration above succeeded:
	// this registration is the load witness. Bare name (no leading --),
	// boolean.
	pi.registerFlag("df-worker-guard-v1", {
		type: "boolean",
		default: false,
		description: "Daintree OMP worker guard (fail-closed tool_call policy) is loaded.",
	});
}

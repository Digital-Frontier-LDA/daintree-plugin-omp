# Oh My Pi verification record

**Private draft. Unqualified for unattended work.** This is a source review. It does not install or activate an agent.

## Identity

The [Oh My Pi v19.7.0 release](https://github.com/can1357/oh-my-pi/releases/tag/v19.7.0) was published 2026-12-15 at `3f8bb10314a384db288cd724e52bcb93b590217c`. The upstream package is `@oh-my-pi/pi-coding-agent`, licensed MIT. The plugin registers the separate executable `omp`, outside the 0.54.0 built-in list. The local SVG is original. The plugin ships no CLI code or binary.

The installed Pro executable has SHA-256 `f392147ef836de1982375d83b3449bf394fcadef0f5b849c008e660e17aea6ab`. Its bytes match the [Apple silicon release asset](https://github.com/can1357/oh-my-pi/releases/download/v19.7.0/omp-darwin-arm64) digest reported by GitHub. Independently validate the [checksums](https://github.com/can1357/oh-my-pi/releases/download/v19.7.0/SHA256SUMS.txt), [signature](https://github.com/can1357/oh-my-pi/releases/download/v19.7.0/SHA256SUMS.txt.p7s), signer and exact executable before any use. Do not silently substitute a newer release.

- [packages/coding-agent/package.json 2-4](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/package.json#L2-L4)
- [packages/coding-agent/package.json 17](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/package.json#L17)
- [packages/coding-agent/package.json 30-31](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/package.json#L30-L31)
- [LICENSE 1-9](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/LICENSE#L1-L9)

## Registration and launch

At 2026-12-17 19:00:00 UTC Daintree 0.54.0 accepted this manifest in user scope with zero errors and zero warnings. SHA-256 `f5661fe88b12907e42a24318049ec0a8d08958db3646ae94d313361656ca5fbd`. Checked the pinned schema, sole `agent:register` capability, executable, arguments, prompts, resume metadata, icon, skill, path types, ignore rules and fixture structure. No reload or install took place.

The documented interactive form uses the launch subcommand, end-of-options marker and one message. Print adds `-p` and exits after the reply. The samples in launch.json exercise prompt forms without caller flags. Omit the subcommand and prompt on an empty launch. A fresh unused UUID goes before prompt flags. An existing assigned UUID may reopen a session. Never combine assignment with `--continue`, `--session`, `--resume` or `--restore`. Exact resume requires a verified ID. Latest resume is separate. Refuse uncertain saved flags, sessions or profiles.

A worker starts with an empty message and the mandatory flags. Verify the running CLI and controls before sending any task separately with handback enabled. Never use an inline prompt as a substitute for that verification.

- [docs/cli-reference.md 33-36](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/cli-reference.md#L33-L36)
- [docs/cli-reference.md 48-50](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/cli-reference.md#L48-L50)
- [docs/cli-reference.md 63-66](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/cli-reference.md#L63-L66)
- [docs/cli-reference.md 86-95](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/cli-reference.md#L86-L95)
- [docs/cli-reference.md 110-119](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/cli-reference.md#L110-L119)
- [docs/cli-reference.md 127](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/cli-reference.md#L127)
- [docs/cli-reference.md 147-150](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/cli-reference.md#L147-L150)
- [docs/cli-reference.md 171-179](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/cli-reference.md#L171-L179)

- [shared/types/agentSettings.ts 1070-1099](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/shared/types/agentSettings.ts#L1070-L1099)
- [shared/types/agentSettings.ts 1119-1155](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/shared/types/agentSettings.ts#L1119-L1155)
- [shared/types/agentSettings.ts 1282-1335](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/shared/types/agentSettings.ts#L1282-L1335)

## Terminal state

The supported text layout uses an unnamed session with automatic titles disabled, Unicode Escape and `composer.tokenRate` false. The horizontal inset is zero or one cell. The glyph or label adds one more space. The indicator can therefore start after one or two spaces, with one separator between a visible Escape glyph and the message. An exact transcript quotation is ambiguous. Titles, throughput trailers, custom glyphs and wrapped or cropped labels may not match. Do not infer completion, idle or editor state from a missing match.

There are 4 positive and 12 negative synthetic rows. The primary detection window covers ten lines using the host case-insensitive multiline mode. Confidence 0.9 is a proposed threshold. No prompt hints or input reader are declared. Live screen fixtures and calibration are pending.

- [packages/coding-agent/src/modes/interactive/working.ts 14](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/modes/interactive/working.ts#L14)
- [packages/coding-agent/src/modes/interactive/working.ts 82-85](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/modes/interactive/working.ts#L82-L85)
- [packages/coding-agent/src/ui/dock/working.tsx 120-122](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/ui/dock/working.tsx#L120-L122)
- [packages/tui/src/theme/keys.ts 86-88](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/tui/src/theme/keys.ts#L86-L88)
- [packages/coding-agent/src/ui/styles/terminal-padding.ts 5-12](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/ui/styles/terminal-padding.ts#L5-L12)
- [packages/coding-agent/src/ui/styles/dock/working.ts 74-77](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/ui/styles/dock/working.ts#L74-L77)
- [packages/coding-agent/src/ui/styles/dock/working.ts 123-127](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/ui/styles/dock/working.ts#L123-L127)
- [packages/coding-agent/src/ui/styles/dock/working.ts 147-154](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/ui/styles/dock/working.ts#L147-L154)
- [packages/coding-agent/src/modes/interactive-mode.ts 974-980](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/modes/interactive-mode.ts#L974-L980)
- [packages/coding-agent/src/modes/interactive-mode.ts 994-1005](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/modes/interactive-mode.ts#L994-L1005)
- [packages/coding-agent/src/modes/settings.ts 148-166](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/modes/settings.ts#L148-L166)

- [electron/services/pty/terminalActivityPatterns.ts 118-127](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/electron/services/pty/terminalActivityPatterns.ts#L118-L127)
- [electron/services/pty/AgentPatternDetector.ts 210-225](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/electron/services/pty/AgentPatternDetector.ts#L210-L225)
- [electron/services/pty/AgentPatternDetector.ts 277-291](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/electron/services/pty/AgentPatternDetector.ts#L277-L291)

## Guard

Use the dedicated trusted extension loader with one pinned absolute file. A missing file, load error or unregistered required flag is a startup error. The source routes block decisions and handler failures before tool execution. Still require independent proof of zero model traffic before a startup failure. Pass `--trusted-extension` followed by one verified absolute path and put `--df-worker-guard-v1` last. Do not mix in `-e` or `--no-tools`. An omitted mandatory argument must be caught independently before launch. A recognized flag alone cannot establish file integrity, tool identity, handler enforcement or confinement.

Keep the following sibling files outside the archive. Require mode 0444 and these SHA-256 values before a launch.

| Required file | SHA-256 |
|---|---|
| `guard/omp-worker-guard.ts` | `3e8ccb789665ef7ce7e5b9f19cd39acef88c0f3da9746c85f63e79829547e0fd` |
| `guard/policy.mjs` | `0e3570ad556ef615094d7b9eb5822b0e494cde39f15f66e4ba5aede24680da9d` |

- [packages/coding-agent/src/cli/args.ts 285-305](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/cli/args.ts#L285-L305)
- [packages/coding-agent/src/extensibility/extensions/session-discovery.ts 75-104](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/extensibility/extensions/session-discovery.ts#L75-L104)
- [packages/coding-agent/src/main.ts 590-594](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/main.ts#L590-L594)
- [packages/coding-agent/src/main.ts 2365-2399](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/main.ts#L2365-L2399)
- [packages/coding-agent/src/extensibility/extensions/types.ts 1878-1885](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/extensibility/extensions/types.ts#L1878-L1885)
- [packages/coding-agent/src/extensibility/extensions/types.ts 2299](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/extensibility/extensions/types.ts#L2299)
- [packages/coding-agent/src/extensibility/extensions/types.ts 2406-2413](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/extensibility/extensions/types.ts#L2406-L2413)
- [packages/coding-agent/src/extensibility/extensions/runner.ts 2802-2846](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/extensibility/extensions/runner.ts#L2802-L2846)
- [packages/coding-agent/src/extensibility/extensions/wrapper.ts 388-411](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/extensibility/extensions/wrapper.ts#L388-L411)
- [packages/coding-agent/src/extensibility/extensions/wrapper.ts 423-429](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/extensibility/extensions/wrapper.ts#L423-L429)
- [packages/coding-agent/src/extensibility/extensions/wrapper.ts 686](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/extensibility/extensions/wrapper.ts#L686)
- [packages/coding-agent/src/tools/registry.ts 640-664](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/src/tools/registry.ts#L640-L664)

## Provider control

Use an empty home and the default profile with a private `PI_CODING_AGENT_DIR`. Named profiles ignore this relocation. Require a reviewed host helper for the exact provider, endpoint `https://api.flynn.digitalfrontier.so/v1` and sole model `flynn/qwen3.8-27b-thinking` at high. Fail before launch if the runtime reference is missing or empty. The CLI may treat a missing environment name as literal input. Keep all keys out of files and arguments.

Set `retry.modelFallback` false, `contextPromotion.enabled` false and `compat.thinkingFormat` to `openai`. Explicit format selection avoids automatic format probes. Inspect the actual high-effort request, effective tools and absence of alternate routes. Offline mode can still use the network. Require separate process, workspace and network confinement, and exclude discovery, auxiliary models, updates, MCP and tool substitutions.

- [docs/settings.md 24-26](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/settings.md#L24-L26)
- [docs/settings.md 712-715](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/settings.md#L712-L715)
- [docs/settings.md 723-729](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/settings.md#L723-L729)
- [docs/settings.md 935](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/settings.md#L935)
- [docs/models.md 69-108](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/models.md#L69-L108)
- [docs/models.md 237-249](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/models.md#L237-L249)
- [docs/models.md 520-532](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/models.md#L520-L532)
- [docs/models.md 894-910](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/docs/models.md#L894-L910)
- [packages/coding-agent/test/model-registry.test.ts 1182](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/coding-agent/test/model-registry.test.ts#L1182)
- [packages/ai/src/providers/openai-shared.ts 1370-1381](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/ai/src/providers/openai-shared.ts#L1370-L1381)
- [packages/ai/src/providers/openai-shared.ts 1419-1423](https://github.com/can1357/oh-my-pi/blob/3f8bb10314a384db288cd724e52bcb93b590217c/packages/ai/src/providers/openai-shared.ts#L1419-L1423)

## Validator controls

`test/sdk-schema.test.mjs` requires a fresh, private, writable `TMPDIR` outside the checkout. The SDK [uses issue paths in diagnostics](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/packages/daintree-plugin/src/commands/validate.ts#L87-L111). Require zero warnings and only the stated error for each refusal.

| Manifest | Origin | Required outcome |
|---|---|---|
| Original | User | Accept |
| Original | Project | [Missing project declaration](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/electron/schemas/plugin/validation/scope.ts#L56-L65) at `scope` |
| Only `scope` set to `project` | Project | [App-wide agent registration unavailable](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/electron/schemas/plugin/validation/scope.ts#L155-L178) at `contributes.agents` |
| Only `capabilities` emptied | User | [Missing registration capability](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/electron/schemas/plugin/validation/agents.ts#L15-L31) at `contributes.agents` |

The [project runtime check](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/electron/schemas/plugin/validation/context.ts#L24-L30) uses the declared scope or instance mode. Forcing discovery origin alone cannot substitute for the declared-project control. The [Daintree workspace](https://github.com/daintreehq/daintree/blob/65dbea3a71e9cf6dc4f312cea5387f400000689e/package.json#L32-L36) requires Node 22.23.2 or newer to build this SDK.

## Detection and guard controls

[test/manifest.test.mjs](test/manifest.test.mjs) and [test/prompt-form.test.mjs](test/prompt-form.test.mjs) compare the declared primary patterns in order with fixed regular expression literals using the `im` flags. An altered declaration must fail the comparison. The detection fixtures use the reviewed literals directly.

The [option tests](test/option-scope.test.mjs) add 88 + 78 + 20 = 186 unique inert cases, plus a cardinality assertion, separate from the original 58 parity fixtures in [cases.tsv](guard/cases.tsv). The first 88 cover syntax options, leading assignments, altered arguments and segment boundaries. The next 78 distinguish bare and path-qualified wrappers, read commands, missing targets and nested wrappers. The added 20 cover direct readers, environment changes, versioned names and pipelines or sequences. A separate test checks both command substitution forms and a direct read. See [the guard rules](guard/README.md#syntax-checks).

## Offline proof still required

1. Use a reviewed Linux environment with Node 22.18 or newer, no network, an empty home, Bash and jq. Supply the canonical hook via `P8_HOOK` with SHA-256 `1da32ec5c893559aff1fd3f675bc6f20ec3684c24d5ac9a362a503c3e943e099`. The 58 synthetic rows cover 28 hook cases, 23 shared cases and 7 guard-specific cases. The guard adds direct curl and wget refusals.

2. Supply `P8_SDK_DIR` and `P8_SDK_INDEX_SHA256` from an independently verified, read-only SDK 0.2.0 build of Daintree `65dbea3a71e9cf6dc4f312cea5387f400000689e`. Check the dependency tree and root lock digest `55216a84521f206189103ba66c663ce33d1932ae922211a209ee09fe8ee9d40e` externally. A locally computed entrypoint hash alone is insufficient. Verify user acceptance and project refusal.

3. On the exact commit run `node --test` twice on independent clean exports. Report run IDs and counts. Require zero skips, failures and cancellations. In test/worker-guard.test.mjs check that M1 catches loss of the deny list, M2 loss of error refusal, M3 loss of tool allowlisting, M4 loss of wrapper handling and M6 loss of assignment refusal. Check each close refusal and every positive path. No execution result is claimed here.

4. Verify SDK package selection in dry-run mode. Compare two independent outputs of `node tools/bundle.mjs pack .` redirected into private scratch. Require the exact five members, matching bytes and SHA-256. Commit the verified SHA256SUMS at the eventual release revision and run `node tools/bundle.mjs verify . SHA256SUMS` on that revision.

## Live and release gates still open

Before deployment, prove a missing, unreadable, corrupt or unregistered guard stops before the first model call. Require an approved per-Mac recipe. Capture sanitized real states, a successful task, blocked Node, pip and curl attempts, latency, CPU and peak RSS relative to the reference worker. Verify the saved receipt matches the latest submission and the same owned launch. Show that drafts, unknown input, stale evidence and changing output prevent a close. Confirm inventory removal and process exit separately. Keep every failure visible.

Independent review, exact-head Sentinel FINAL, authorized merge, signed-off release assets and a separately reviewed catalog entry remain outstanding.

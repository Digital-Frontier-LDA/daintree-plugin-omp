# Oh My Pi agent plugin (digitalfrontier.omp)

A declarative, app-level Daintree plugin that registers the Oh My Pi (omp) coding agent CLI as a first-class Daintree agent. There is no build, no committed dist, and no panel. Daintree does not build this plugin.

## Targets

- Oh My Pi v19.7.0, pinned at can1357/oh-my-pi 3f8bb10314a384db288cd724e52bcb93b590217c
- Daintree 0.54.0 or later, per the manifest engines field

## Distributable archive

The five-member archive contains only plugin.json, README.md, LICENSE, the icon, and the skill. The guard and the close-gate tool are source-only, live outside the archive, and do not ship with it.

- plugin.json holds the manifest, the agent contribution, the skill contribution, and the `agent:register` capability
- skills/operating-omp.md is the operating skill
- The icon is the referenced `./icons/omp.svg`

## Source-only files

- guard/omp-worker-guard.ts is the fail-closed tool_call guard
- guard/policy.mjs is the policy module the guard imports for `judgeToolCall` and the fixed refusal reasons
- guard/README.md covers guard loading, the refusal rules, and the known limitations
- tools/close-gate.mjs is the reference close gate logic

## Agent contribution

- Named launch of omp with working-state detection on the padded `Working…` pattern, which is ambiguous: a bare line is a negative and a match alone proves neither activity nor completion
- Session resume by session id, and session-id assignment for a fresh session
- Interactive and headless first-prompt forms behind a literal `--` delimiter. The headless form exits after the reply
- Discovery of the executable by name and by the registered native path

## Worker gate

An empty worker launch is driven by `agentLaunchFlags` carrying `--trusted-extension` with one separate verified absolute path and the final `--df-worker-guard-v1`; it carries no `-e` and no `--no-tools`. That path is fail-closed. A plain extension load is fail-open and is not for workers. The recognized `--df-worker-guard-v1` witnesses registration only; its presence in argv proves nothing about a live session, and recognizing the guard under a verified file hash is only a registration check. A guarded startup failure — a missing or broken guard aborting the launch before any model traffic — is a required test. Live refusal proof is still pending. The guard README carries the refusal rules and every known limitation.

## Launch environment limits

- An isolated `--profile` isolates named config, auth, cache, and sessions. It does not isolate environment variables, project settings, or MCP, and those still require separate isolation. The worker runs a fresh default profile in a private agent directory, with no ambient inputs; a profile is not by itself sufficient isolation.
- `retry.modelFallback` is set to false explicitly, as its default is true, so no ambient fallback model takes over
- `--offline` alone is not a network firewall: it still allows MCP and network. Features with no model on the active provider are skipped or fail
- No `--no-tools`. It cannot combine with the trusted-extension path, and the guard allowlist is the tool policy
- The sole model is flynn/qwen3.8-27b-thinking at high thinking
- Provider settings: `compat.thinkingFormat` is `openai` to disable automatic probes, `contextPromotion.enabled` is false, and no alternate helpers are configured. No real secret is stored in any file; the provider key is an environment variable name. Because a missing or empty env name can resolve to a literal, a reviewed host helper checks the key is set and non-empty before launch and fails closed when it is not.
- No startup prompt and no draft hints
- The candidate expects a new unnamed session, `--no-title`, `composer.tokenRate` explicitly false, default Unicode keys, and no title or token-rate trailer in the working row; all these controls are required and unverified.

## Status

This is a private draft; no run is verified. Nothing here proves the guard blocks in a live OMP process, that the pinned extracts match the pinned SHA, or that any launch form works. A separate task send requires prior verification of the live version, effective tools, effort, route, and refusal; none is claimed. No check is claimed to have run, no profile is claimed sufficient, and this plugin is not ready for use.

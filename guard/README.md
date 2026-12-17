# OMP worker guard

A fail-closed extension for Oh My Pi v19.7.0 workers. It wires the policy module beside it into OMP's `tool_call` event, which fires before a tool executes and can block it (v19.7.0 extensibility/extensions/types.ts:1917-1925). The guard refuses the commands and tools a fleet worker must not run. Any error while judging refuses the call, and the refusal reasons are fixed, bounded strings that never echo the command, the input, a tool name, or an error message.

The guard is outside the plugin's archive. The plugin is declarative, ships no dist, and Daintree does not build it. The worker launcher loads the guard file directly through the OMP CLI.

## Loading (--trusted-extension, not -e)

- The flag is a repeatable allowlist of existing absolute module files. On this path the exact trusted external module list replaces ambient discovery and package-root sub-discovery, and it cannot be combined with `--extension`, `-e`, or `--hook` (v19.7.0 docs/cli-reference.md, cli/args.ts:291-293).
- Each value must be non-empty, not a flag, and absolute at parse time (cli/args.ts:284-300), and an existing regular file at load time. A missing file, a directory, or a broken symlink is rejected (session-discovery.ts:75-102, which rechecks each path at use).
- Any trusted-extension load error aborts startup. main.ts:2393 calls assertTrustedExtensionsLoaded (main.ts:590-594) inside the 2365-2399 block, so a missing, unreadable, or corrupt guard stops the launch during startup. No exit code is asserted for that path.
- Unrecognized flags and invalid enum values exit 2, checked after extension flags are recognized (main.ts:2370-2390, main.ts:2397-2399).
- Do not use `--extension`, `-e`, or `--hook` for workers. On the non-trusted path, load errors become startup notices and the session continues (main.ts:2394), which is fail-open, and that path also discovers ambient extensions a worker should not have (session-discovery.ts:93-104 binds only the trusted files).

## Launch shape and witness flag

- The launcher passes the guard file's absolute path as the sole `--trusted-extension` value, one distinct verified absolute path, and on this path the exact trusted external module list replaces ambient discovery.
- The launch is all flags with an empty prompt and no startup prompt, and it carries no `-e` and no `--no-tools`.
- The final argument is the witness flag `--df-worker-guard-v1`, a boolean flag the guard factory registers after the `tool_call` handler registers.
- The witness flag is a load witness only. Ordered flag acceptance proves neither the integrity of the file's bytes nor live enforcement in a session, and its presence in argv proves nothing about a live session. This document makes no claim the handler is live.

## What it refuses

The allowed tool names are `bash`, `read`, `edit`, `write`, `grep` and `find`. The policy blocks listed interpreters, test runners, heavy commands and direct `curl` or `wget` calls by basename. This first-word check can miss indirect calls, fragmented quoting and script contents. Require independent confinement. Commands a person types in the OMP editor with `!` use `user_bash` outside the `tool_call` gate.

## Unproven

These need independent verification before a separate task.

- The pinned source references (docs/cli-reference.md, session-discovery.ts, main.ts, cli/args.ts, extensibility/extensions/types.ts at can1357/oh-my-pi 3f8bb10314a384db288cd724e52bcb93b590217c) are static extracts for review, and the pinned files' bytes are not verified here.
- The guard file's own bytes and the policy module's bytes are not verified here.
- The OMP tool inventory at the pinned SHA, including any tools from ambient extensions, is not verified here. In the verified v19.7.0 source, packages/coding-agent/src/tools/registry.ts:651-653 declares glob, grep, and find separately. The guard's allowlist includes grep and find, and it refuses glob. The inventory still needs live proof.
- The worker's absence of MCP servers and its OS-level confinement are not verified here.
- The actual model and effort the worker runs are not verified here.
- Zero traffic on a failed launch, and a live refusal in a real OMP process, are not proven here. The flag runtime semantics (value propagation, unknown-flag rejection when the registration is absent) are asserted from the extracts.
- The policy module (`policy.mjs`) is a required path at load and is checked separately.
- Parity with the fleet hook is exercised in test/hook-parity.test.mjs. No test run is claimed here, and the guard is not ready to use.

## Syntax checks

After leading assignments, the policy refuses recognized wrappers by default. These include the five shells below and `env`, `exec`, `xargs`, `nohup`, `time`, `command`, `builtin`, `source`, `.` (dot), `eval`, `sudo`, `nice` and `timeout`. A wrapper with a path is always refused.

Bare `bash`, `sh`, `zsh`, `dash` or `ksh` may use exactly one syntax option (`-n`, `-nx` or `-xn`) followed by one static filename. The filename may include a path. Additional flags, a second file or another wrapper in front of the shell cause refusal.

Bare `command` or `env` with no options may stand directly in front of one of `cat`, `grep`, `head`, `ls`, `rg` or `wc`. Only `env` may carry ordinary assignments between it and that word. A missing, flag-like, dynamic or ambiguous target behind the wrapper is refused.

The 58 parity fixtures in `cases.tsv` are separate from the 166 rows in [`test/option-scope.test.mjs`](../test/option-scope.test.mjs).

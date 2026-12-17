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

- bash. The guard splits each command into segments at the shell separators (the semicolon, the double ampersand, the double pipe, the single pipe, the ampersand, parentheses, braces, command substitution, and the newline), treats quotes as spaces, strips `NAME=value` prefixes and the wrapper words bash, sh, zsh, dash, ksh, env, exec, xargs, nohup, time, command, builtin, source, dot, sudo, nice, and timeout, then judges the first word of every segment.
- Refused commands. python*, pytest, py.test, pip*, uv, uvx, heavy, heavy-pool, shellcheck, unittest, node, ruby, perl, deno, bun, *-tests.sh, *_test.sh, *.py.
- curl and wget are always refused. No host allowlist exists, and adding one needs a policy decision.
- Syntax-only bash -n and sh -n, and reading files that mention these words, stay allowed.
- Other tools. The guard's fixed allowlist is bash, read, edit, write, grep, and find, and any other tool name, such as MCP, custom, or extension tools, eval, task, or browser, is refused. The OMP tool inventory at the pinned SHA is not asserted here.

## Known limitations

The guard judges words, not what bash will execute. The following stay allowed, and closing them needs an OS-level sandbox or a rule change.

- `eval node -v`
- `"no"de -v`, where the quotes become spaces so the first word is no
- a command that wraps the interpreter word in backticks, where the backticks become spaces so the first word stops being node
- `npm test` and `npx`, which run node indirectly
- a script written with write and run with `sh script.sh`
- OMP's own `!command` typed by a person in the editor, which is a `user_bash` call the `tool_call` gate does not see

## Unproven

These need independent verification before a separate task.

- The pinned source references (docs/cli-reference.md, session-discovery.ts, main.ts, cli/args.ts, extensibility/extensions/types.ts at can1357/oh-my-pi 3f8bb10314a384db288cd724e52bcb93b590217c) are static extracts for review, and the pinned files' bytes are not verified here.
- The guard file's own bytes and the policy module's bytes are not verified here.
- The OMP tool inventory at the pinned SHA, including any tools from ambient extensions, is not verified here. In the verified v19.7.0 source, packages/coding-agent/src/tools/registry.ts:651-653 declares glob, grep, and find separately. The guard's allowlist includes grep and find, and it refuses glob. The inventory still needs live proof.
- The worker's absence of MCP servers and its OS-level confinement are not verified here.
- The actual model and effort the worker runs are not verified here.
- Zero traffic on a failed launch, and a live refusal in a real OMP process, are not proven here. The flag runtime semantics (value propagation, unknown-flag rejection when the registration is absent) are asserted from the extracts.
- The policy module the guard imports is a required path at load, and its presence in this candidate is not asserted here.
- Parity with the fleet hook is exercised in test/hook-parity.test.mjs. No test run is claimed here, and the guard is not ready to use.

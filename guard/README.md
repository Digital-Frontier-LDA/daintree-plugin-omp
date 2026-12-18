# OMP worker guard

An Oh My Pi extension that makes an OMP worker refuse, fail-closed, the commands
the fleet's Claude Code worker hook refuses. It ports
`~/.daintree/ga-shared/policy/no-interpreter-hook.sh`
(sha256 `1da32ec5…`), which covers the 10 deny rules of
`qwen-worker-settings.json` (`90c70ea4…`: python, python3, pytest, uv run, uv,
pip, pip3, heavy, heavy-pool, shellcheck), and is an exact port of the Pi
worker guard (digitalfrontier.pi PR #9).

| File | Role |
|---|---|
| `policy.mjs` | The rules, as plain JavaScript: `judgeBash(command)`, `judgeToolCall(toolName, input)`. No dependencies. |
| `omp-worker-guard.ts` | The OMP extension: on `tool_call`, blocks whatever `policy.mjs` refuses. |
| `cases.tsv` | Shared cases: the hook selftest's 28, plus the guard's additions. |
| `parity.sh` | Runs the real fleet hook on `cases.tsv` (bash + jq) to prove the cases are the hook's verdicts. |
| `../test/worker-guard.test.mjs` | Runs `policy.mjs` on every case (`node --test test/worker-guard.test.mjs`, on heavy). |

## Loading — `--trusted-extension`, not `-e`

```
omp --trusted-extension ~/.daintree/ga-shared/policy/omp-worker-guard/omp-worker-guard.ts …
```

- `--trusted-extension` is OMP's **fail-closed** extension-loading path
  (`docs/extension-loading.md`, "Exact module allowlist"): "A load failure
  aborts startup rather than silently dropping an allowlisted module."
  In source at v19.7.0 (`3f8bb103`): a non-absolute path is a usage error at
  parse time (exit 2, `packages/coding-agent/src/cli/args.ts:298-299`); an
  absolute but missing file throws a plain `Error` in `requireTrustedModulePath`
  (`packages/coding-agent/src/extensibility/extensions/session-discovery.ts:82`);
  and `assertTrustedExtensionsLoaded` throws on any load error
  (`packages/coding-agent/src/main.ts:590-592`). Those are plain `Error`s (not
  `CliUsageError`), so they abort startup with a nonzero exit through the CLI's
  error boundary — the session never starts. A missing or corrupt guard
  therefore stops `omp` **before any model call**.
- **Do not use `--extension`/`-e`/`--hook` for workers.** In the session path
  (`packages/coding-agent/src/sdk.ts`, the `Failed to load extension` loops),
  a failed explicit-extension load is **logged and the session continues
  unguarded** — that is fail-open. (`-e`/`--hook` also cannot carry a
  missing-file hard error the same way, and they load ambient extensions
  alongside, which a worker should not have.)
- `--trusted-extension` cannot be combined with `-e`/`--hook`/`--no-tools`
  (`packages/coding-agent/src/cli/args.ts`), takes only absolute existing-file
  paths, and disables ambient extension discovery — the worker loads exactly
  this guard and nothing else.

## What it refuses

- **bash:** the first word of every command segment (split on `;`, `&&`, `||`,
  `|`, `&`, `( ) { }`, `$(` and newlines, with quotes treated as spaces) after
  stripping `NAME=value` and the wrappers `bash sh zsh dash ksh env exec xargs
  nohup time command builtin source . sudo nice timeout`.
  - Refused: `python*`, `pytest`, `py.test`, `pip*`, `uv`, `uvx`, `heavy`,
    `heavy-pool`, `shellcheck`, `unittest`, `node`, `ruby`, `perl`, `deno`,
    `bun`, `*-tests.sh`, `*_test.sh`, `*.py`.
  - **Beyond the hook:** `curl` and `wget`, always. No host allowlist exists
    yet; adding one needs a GA decision.
  - `bash -n` / `sh -n` (syntax check only) and reading files that mention
    these words stay allowed.
- **Other tools:** only `bash`, `read`, `edit`, `write`, `grep`, `find` are
  allowed (OMP's tool names, `docs/tools/*.md` at the pinned SHA); any other
  tool (MCP, custom, extension tools, `eval`, `task`, `browser`, …) is refused.
- Any error while judging refuses the call.

## Known gaps (shared with the hook, kept for parity)

The guard judges words, not what bash will execute. These are allowed by both
the hook and the guard: `eval node -v`, `"no"de -v` (quotes become spaces, so
the first word is `no`), `` a`node` -v `` (backticks become spaces),
`npm test` / `npx …` (run node indirectly), a script written with `write` and
run with `sh script.sh`, and OMP's own `!command` typed by a person in the
editor (a `user_bash` call the `tool_call` gate does not see). Closing them
needs an OS-level sandbox or a shared rule change, for both the hook and the
guard.

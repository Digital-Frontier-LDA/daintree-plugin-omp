---
description: How to drive the Oh My Pi (omp) coding agent from Daintree — guarded launch, headless one-shots, session resume, the Flynn/Qwen preset, and the close rule.
---

# Operating Oh My Pi (omp)

Oh My Pi (`omp`, home `omp.sh`) is a terminal AI coding agent with built-in
`read`, `edit`, `write`, `bash`, `grep`, `find`, `eval`, `task`, and other
tools. Its binary is `omp`; its state lives in `~/.omp`. It is a separate
product from Pi (it was originally built on Pi, but has its own CLI, install,
binary and state). Use it to delegate self-contained coding tasks.

## Guarded launch (workers)

Every worker launch loads the fail-closed guard through OMP's own
`--trusted-extension` mechanism:

```
omp --trusted-extension ~/.daintree/ga-shared/policy/omp-worker-guard/omp-worker-guard.ts …
```

- A missing, unreadable or corrupt guard makes `omp` abort with a nonzero exit
  **before any model call** (fail-closed: `--trusted-extension` takes only
  absolute, existing-file paths, and any missing-file or load failure throws at
  startup so the session never begins).
- Never use `--extension`/`-e`/`--hook` for a worker: a failed `-e` load is only
  logged and the session continues unguarded.
- The guard refuses executing an interpreter, test runner, `heavy`, `curl`,
  `wget`, and a `*-tests.sh`/`*_test.sh`/`*.py` script; it allows only the tools
  `bash`, `read`, `edit`, `write`, `grep`, `find`. On screen you will see
  `REFUSED by the OMP worker guard …` for refused calls. That is expected.

## One-shot (headless) runs — preferred for automation

```
omp -p "Fix the failing test in src/foo.test.ts"
omp -p --model "anthropic/claude-sonnet-4-5" "Refactor the auth module"
omp -p -- "A prompt that starts with a dash"   # -- ends option parsing
omp -p @README.md "Turn this into a checklist" # @paths attach files
```

- `-p`/`--print` processes the prompt and exits (the `exits-after-reply` mode);
  the final assistant message is the last stdout output.
- Exit status 0 on success. Non-zero codes: 1 = turn/usage error, 2 = usage
  error, 3 = `--max-cost` stopped the run, 4 = no valid result.
- `--` ends flag parsing; everything after it is literal message text even if it
  looks like a flag or a subcommand (`models`, `plugin list`, `--model x`).
  This is why Daintree's prompt form places `--` immediately before the prompt.

## Interactive sessions

```
omp                  # new interactive session in the current directory
omp "initial prompt" # interactive with a first message
omp --continue       # reopen the most recent session for this directory
omp --resume         # interactive session picker
omp --session <id>   # resume by id prefix or path
omp --fork <id>      # fork a session into a new one
```

- `--session-id <uuid>` opens the saved session with this id, or starts one
  under it when none exists — "so a launcher can pass the same id every time".
  Daintree's `resume.assignSessionIdArgs` uses it; the emitted argv puts the id
  **before** the `-- <prompt>` marker, so the id is always parsed as a flag.

## Sessions

- Stored under `~/.omp` (or the active profile / `PI_CONFIG_DIR` root). Each
  session records its working directory.
- Sessions compact automatically near the model's context limit.

## Keyless Flynn/Qwen preset

To run OMP on Flynn with no key ever in the manifest, repo, preset, argv or a
committed config, point a custom provider at Flynn's OpenAI-compatible base URL
in `~/.omp/agent/models.yml` (the host's reviewed helper supplies the key at
runtime via `apiKey: !<helper>` or an env var — never a literal):

```yaml
providers:
  flynn:
    baseUrl: https://api.flynn.digitalfrontier.so/v1
    apiKey: FLYNN_API_KEY   # an env var name, or "!<helper>" — resolved at runtime
    api: openai-completions
    auth: apiKey
    models:
      - id: qwen3.8-27b-thinking
        api: openai-completions
        reasoning: true
        input: [text, image]
        contextWindow: 262144
        maxTokens: 32768
```

Then select it with **no fallback model**:

```
omp --model "flynn/qwen3.8-27b-thinking" --thinking high …
```

- `--model` takes `provider/model`; with a provider the id must be exact.
  Optional `:level:speed` suffixes (e.g. `…:high:fast`).
- `--thinking <level>`: `off|minimal|low|medium|high|xhigh|max|persistent|auto`.
  Use `high` or above for the Qwen worker.
- There is no fallback model: if the endpoint is unreachable the run fails.

## Gotchas

- OMP prompts per tool by default. Do **not** add `--yolo`/`--auto-approve`/
  `--approval-mode yolo` — that is a blanket permission bypass the owner has not
  approved; the guard and OMP's own prompts stay in force.
- OMP reads project context files (`AGENTS.md`, `CLAUDE.md`, `.claude/`, MCP
  config) natively; nothing is injected by this plugin.
- A session cannot follow a moved project folder.

## Close rule (matches the plugin standard §4)

Close an OMP pane **only when both** of these hold:

1. **Own launch:** the exact `terminalId` and incarnation are your own launch,
   the pane is in `terminal.list({owned:true})`, and you close it through
   `terminal.closeOwned`.
2. **Finished:** the `done` handback token matches your latest send, and
   nothing is pending.

Anything else goes to the person.

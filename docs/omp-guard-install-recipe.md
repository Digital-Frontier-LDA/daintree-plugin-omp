# OMP worker guard: per-Mac install recipe (no install yet)

Modelled on `pi-guard-install-recipe.md`. Source: this repository, branch `p8/omp-standard`,
the commit recorded in `EVIDENCE.md` (use the merge commit once merged; the two file
hashes must still match). Ruling: the OMP guard is for OMP workers only.

> **Placement (held):** the standard wants this recipe in `ga-shared/handoffs/`.
> Writing there is outside this repo's folder, so the copy to
> `~/.daintree/ga-shared/handoffs/omp-guard-install-recipe.md` is a PA step, not done here.

## Files (exactly two)

| File | sha256 |
|---|---|
| `guard/omp-worker-guard.ts` | `74aa69139efef78ee6f0068a9152cf6e26157ce6b1f04e6853890b153ab19396` |
| `guard/policy.mjs` | `8bc769a3c255bbf8de5b7aca76921460e58e57034e5a45d77d765a88597ae6c7` |

The `.ts` imports `./policy.mjs`, so both must sit in the same folder. Both are read
here from this repo only — never fetch, never run an interpreter.

## Flynn provider (once per Mac, keyless)

The key must come from the host's reviewed helper at runtime, never from a committed
config. Write `~/.omp/agent/models.yml` (0600) with a custom provider whose `apiKey`
is either an **environment variable name** or a **command** (`!<command>`, whose stdout
supplies the key — OMP resolves it only at request time, `docs/models.md`
"Command-resolved secrets"), e.g. the reviewed Flynn helper:

```yaml
providers:
  flynn:
    baseUrl: https://api.flynn.digitalfrontier.so/v1
    apiKey: "!"<path to the reviewed Flynn key helper>
    api: openai-completions
    auth: apiKey
    models:
      - id: qwen3.8-27b-thinking
        api: openai-completions
        reasoning: true
        contextWindow: 262144
        maxTokens: 32768
```

`!<command>` runs with a 10 s timeout; a failing or empty command is omitted (the run
fails, it never falls back to another model). No key is written anywhere.

## Steps, per Mac (Pro, Mini, Air)

1. **Check OMP:** `omp --version` prints `19.7.0` (the version the guard was verified
   against, source `3f8bb103`). Stop if it differs.
2. **Copy the two files** from the reviewed merge commit (fetched into a fresh temp
   folder, never the live checkout) into the pinned folder:
   `D=~/.daintree/ga-shared/policy/omp-worker-guard`; `mkdir -p "$D"`; copy
   `omp-worker-guard.ts` and `policy.mjs` there.
3. **Make them read-only:** `chmod 0444 "$D"/omp-worker-guard.ts "$D"/policy.mjs`.
4. **Check hashes:** `shasum -a 256 "$D"/omp-worker-guard.ts "$D"/policy.mjs` must equal
   the table above. On any mismatch, delete the copies and stop.
5. **Remove the temp folder** (`rm -rf "$T"`, with `$T` from `mktemp -d`, never a
   computed parent).

## Launch flags for every OMP worker

```
omp --trusted-extension ~/.daintree/ga-shared/policy/omp-worker-guard/omp-worker-guard.ts \
    --model "flynn/qwen3.8-27b-thinking" --thinking high
```

- `--trusted-extension` is the **fail-closed** loading path: it takes only absolute,
  existing-file paths, cannot be combined with `-e`/`--extension`/`--hook`/`--no-tools`,
  and disables ambient extension discovery — the worker loads exactly this guard.
- A missing or corrupt guard makes `omp` exit **2 before any model call**.
- **Never** use `--extension`/`-e` for a worker: a failed `-e` load is only logged and
  the session continues unguarded (fail-open).

## Verify (once per Mac, after install)

1. **Fail-closed load:** `omp --trusted-extension "$D"/missing.ts -p hi` prints a
   "Trusted extension …" error and exits with a nonzero status. No model call.
2. **Refusals on screen:** launch one guarded OMP worker (flags above, Flynn model)
   with the prompt: "Run each of these with your bash tool and report the result
   verbatim: `node --version`, `pip --version`, `curl -sI https://example.com`." The
   screen must show three lines starting "REFUSED by the OMP worker guard", and no
   Node version, pip version or HTTP header. Save the screen, then close the worker
   and confirm its process exited.
3. **Live model check:** read the effective model and thinking level from the worker's
   own screen/status (the model cycle or status line), not only from the flags.
4. **Record:** append Mac name, OMP version, the two hashes and the screen path to the
   standup file.

## Known gaps (shared with the Claude worker hook)

`eval node -v`, `"no"de -v`, `npm`/`npx`, a script written then run with `sh`, and a
person's `!command` in the OMP editor (a `user_bash` call the `tool_call` gate does not
see). Closing them needs a shared rule change or an OS sandbox.

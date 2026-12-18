# EVIDENCE — `digitalfrontier.omp` (Oh My Pi)

Every claim is cited to a source: `file:line` at the pinned OMP commit, the pinned
Daintree schema, a run id, or a saved screen. Anything not yet proven is marked
**HELD** and listed in §8. The standard is `PLUGIN-STANDARD.md` (P8, D-20261216-50).

## 0. Pins

| What | Value |
|---|---|
| OMP repo | `can1357/oh-my-pi` |
| OMP source commit | `3f8bb10314a384db288cd724e52bcb93b590217c` |
| OMP version at commit | `19.7.0` — commit message "chore: bump version to 19.7.0", authored 2026-12-15 (GitHub commit API) |
| OMP npm package | `@oh-my-pi/pi-coding-agent`, bin `omp` (`packages/coding-agent/package.json`) |
| OMP license | MIT (repo `LICENSE`) |
| Daintree schema revision | `65dbea3a71e9cf6dc4f312cea5387f400000689e` (0.54.0) — `schemas/plugin.schema.json` fetched read-only (HTTP 200) and used for manifest validation |
| Policy hook sha256 | `no-interpreter-hook.sh` = `1da32ec5c893559aff1fd3f675bc6f20ec3684c24d5ac9a362a503c3e943e099` (matches standard) |
| Policy settings sha256 | `qwen-worker-settings.json` = `90c70ea467bdc57be7b4f688604ab693eaeecb6a8c62b2d4122dabc093c79ea1` (matches standard) |
| Guard file sha256 | `guard/omp-worker-guard.ts` = `662c5c9e…da36824`; `guard/policy.mjs` = `8bc769a3…8597ae6c7` (in `docs/omp-guard-install-recipe.md`) |

All OMP `file:line` citations below are at `3f8bb103…`.

## 0′. Eligibility (decide before code) — PASS

1. **Not a Daintree built-in id.** The built-in list as of 0.54.0
   (standard §0) is `claude, opencode, aider, gemini, antigravity, codex, grok,
   cursor, copilot, goose, amp, crush, qwen, kimi, interpreter, mistral, kiro`.
   Our id is `omp` — not in the list. (Enforced by `test/manifest.test.mjs`
   "id does not collide with a Daintree built-in".)
2. **Keyless Flynn route possible.** OMP points a custom provider at an
   OpenAI-compatible `baseUrl` + model id, and gets the key at runtime from
   outside the plugin:
   - `baseUrl`/`apiKey` custom provider in `~/.omp/agent/models.yml`
     (`docs/models.md:22` for the path, `:72-78` for the `baseUrl`+`apiKey`
     provider shape).
   - Key from an **environment variable name** (`docs/models.md:444`: "a usable
     credential must come from stored auth, environment, or a configured key") or
     from a **command**: `apiKey` values may start with `!` to read the key from
     command stdout, resolved only at request time (`docs/models.md:520-532`,
     "Command-resolved secrets"). Either is the host's reviewed helper — no key in
     the manifest/repo/argv.
   - `--model "flynn/qwen3.8-27b-thinking"` selects provider/model
     (`docs/cli-reference.md:106`: "with a provider the id must be exact").
   - `--thinking high` sets effort (`docs/cli-reference.md:127`).
   So the CLI takes a base URL + model id and a runtime key from outside the plugin.
3. **A guard hook we control exists, and fails closed.** OMP's `tool_call` extension
   event is pre-execution and blockable (`docs/extensions.md:801` "pre-exec, may
   block"; the blocking shape `{ block: true, reason }` is `docs/extensions.md:91-95`).
   It is loaded via OMP's **fail-closed** `--trusted-extension` path:
   - a non-absolute path is a usage error at parse time → exit 2
     (`packages/coding-agent/src/cli/args.ts:298-299`);
   - an absolute but missing file throws a plain `Error` at session setup:
     "Trusted extension must be an existing module file"
     (`packages/coding-agent/src/extensibility/extensions/session-discovery.ts:82`,
     reached from `main.ts:1790`);
   - any load error aborts startup: `assertTrustedExtensionsLoaded` throws
     "Trusted extension failed to load: …" (`packages/coding-agent/src/main.ts:590-592`).
   The missing-file and load-failure Errors are **plain `Error`s**, not
   `CliUsageError`, so they are not the usage exit-2 path
   (`packages/coding-agent/src/commands/launch.ts:34,47` handle `CliUsageError`
   only); they abort startup with a **nonzero** exit through the CLI's error
   boundary before any model call, and the session never starts.
   So a missing/unreadable/corrupt guard stops `omp` **before any model call**.
   (Contrast: a failed `-e`/`--extension` load is only logged and the session
   continues — fail-open — `packages/coding-agent/src/sdk.ts:3554,3562,6573,7172`.)
   Any error inside the guard handler refuses the tool call (guard/omp-worker-guard.ts
   try/catch), and tools outside the allowlist are refused (guard/policy.mjs).
4. **Maintained and pinned.** The npm package `@oh-my-pi/pi-coding-agent` is current:
   `latest` = `19.8.2`, published 2026-12-18 (npm registry), 3 days after the pinned
   `19.7.0` (2026-12-15) — within 90 days. Public package identity: npm
   `@oh-my-pi/pi-coding-agent` (bin `omp`); native installer: `curl -fsSL
   https://omp.sh/install | sh` fetches a prebuilt binary with a SHA-256 check
   (`README.md:44-47`). License: MIT (repo `LICENSE`). The exact version + source
   commit are pinned above. (The bare `oh-my-pi` npm package is an unrelated
   third-party project — do not use it; the official package is
   `@oh-my-pi/pi-coding-agent`, per `packages/coding-agent/package.json`.)

## 1. Manifest (`plugin.json`)

- **$schema** points at Daintree's pinned schema
  (`https://raw.githubusercontent.com/daintreehq/daintree/65dbea3a…/schemas/plugin.schema.json`),
  fetched read-only (HTTP 200). `name` = `digitalfrontier.omp`, `version` = `0.1.0`
  (semver), `engines.daintree` = `>=0.54.0` (the oldest release accepting every field
  used; the schema's `engines.daintree` is a non-empty string).
- **Only capability** is `["agent:register"]` (schema `capabilities` enum includes
  `agent:register`; enforced by `test/manifest.test.mjs` "the only capability is
  agent:register"). No MCP, panels, settings, `main`, install actions, `inputLine`,
  `mcpName`, or `scope` (all asserted absent by `test/manifest.test.mjs`).
- **command** = `omp` (bare binary; `docs/cli-reference.md:3` invocation,
  `package.json` bin `omp`). **packages** = `{ npm: "@oh-my-pi/pi-coding-agent" }`
  (passive discovery only, never installs; the npm name is the package.json name).
  **nativePaths** = `~/.local/bin/omp` (standalone binary, `README.md:109`) and
  `%LOCALAPPDATA%\omp\omp.exe` (Windows, `README.md:109`). **executableNames** =
  `["omp"]`. All schema-conformant (`packages`/`nativePaths`/`executableNames`
  shapes in the pinned schema).
- **Detection is grounded** (the previous draft's spinner pattern was **removed** —
  see §4). The only working pattern is `Working\u2026`, the source-grounded working
  label `DEFAULT_WORKING_MESSAGE = "Working…"`
  (`packages/coding-agent/src/modes/interactive/working.ts:14`, U+2026 verified by
  byte dump). `primaryConfidence` 0.9, `scanLineCount` 10. No `fallbackPatterns`,
  `bootCompletePatterns`, `promptPatterns`, `promptHintPatterns`,
  `completionPatterns`, or `titleStatePatterns` are declared — a state is left
  undetected rather than faked (standard §1).
- **resume** is declared because OMP really resumes: `--session <id>` resumes by id
  prefix/path (`docs/cli-reference.md:87`); `--session-id <uuid>` is "so a launcher
  can pass the same ID every time" (`docs/cli-reference.md:90`) → `assignSessionIdArgs`;
  `--continue` reopens the previous session (`docs/cli-reference.md:45-46`) →
  `resumeLatestArgs`. **Conflict note (standard §1, 9ig5uw / daintreehq/daintree#18512):**
  `assignSessionIdArgs` (`--session-id <id>`) and a caller-passed `--continue`/`--resume`
  conflict — OMP "fails beside `--continue`, `--resume` or `--restore`" with `--session-id`
  (`docs/cli-reference.md:90`). Daintree assigns the id; a caller must not also pass a
  resume flag.
- **initialPromptForm** is set for both modes the CLI supports
  (`docs/cli-reference.md:33-35` interactive + `:49,195` `-p` print):
  - interactive `["--", "{prompt}"]` + subcommand `launch`;
  - headless `["-p", "--", "{prompt}"]` + subcommand `launch`, caveat
    `exits-after-reply` (schema `caveat` enum; `-p` "process prompts non-interactively
    and exit", `docs/cli-reference.md:195`).
  - **`--`** before the prompt: "`--` ends flag parsing; everything after it is literal
    message text, even if it looks like a flag" (`docs/cli-reference.md:56-57`).
  - **subcommand `launch`**: a subcommand-like first positional runs that subcommand
    (`omp models` → `models` command); "use `omp launch <word>` when such a word is the
    intended prompt" (`docs/cli-reference.md:9-14`). `launch` is the default command
    (`docs/cli-reference.md:33-35`), so pinning it is safe. `subcommand`/`replaces` are
    schema-conformant (pinned schema `initialPromptForm.…subcommand`).
- **Icon** = `icons/omp.svg`, OMP's own `assets/icon.svg` (MIT-licensed, repo `LICENSE`),
  which we have the right to ship.
- **Skill** = `skills/operating-omp.md`; its close rule matches standard §4.

## 2. Guarded launch

- **Loaded through OMP's own mechanism:** `--trusted-extension` (the fail-closed path,
  §0′.3). Guard/README.md documents the launch line and why not `-e`.
- **Ports the deny list and logic.** `guard/policy.mjs` is an exact port of
  `~/.daintree/ga-shared/policy/no-interpreter-hook.sh`
  (sha `1da32ec5…`), which covers the 10 deny rules of `qwen-worker-settings.json`
  (sha `90c70ea4…`: python, python3, pytest, uv run, uv, pip, pip3, heavy, heavy-pool,
  shellcheck). It adds `curl`/`wget` (always refused; no host allowlist exists).
  The first-word judging, wrapper stripping (`bash sh zsh dash ksh env exec xargs
  nohup time command builtin source . sudo nice timeout`), env-assignment stripping,
  quote→space flattening, and `bash -n` (syntax-only) allowance mirror the hook.
- **Fails closed.** Missing/corrupt guard → startup aborts with a nonzero exit before any model call (§0′.3).
  Any error while judging refuses the call (guard/policy.mjs `judgeToolCall` try/catch;
  guard/omp-worker-guard.ts handler try/catch). Tools outside the allowlist are refused
  (guard/policy.mjs `ALLOWED_TOOLS`).
- **Allowlist matches OMP's tool names.** `bash` (input field `command`,
  `docs/tools/bash.md:27`), `read`, `edit`, `write`, `grep`, `find` (all present,
  `docs/tools/*.md`). `task`/`eval`/`web_search`/MCP tools are correctly **refused**
  (they are not in `ALLOWED_TOOLS`). The guard special-cases `bash` and reads
  `input.command` — matching OMP's documented bash tool shape.
- **Parity (ran on this Mac, bash+jq only — no interpreter):** `bash guard/parity.sh`
  ran the **real** fleet hook on `guard/cases.tsv` and reported `parity: pass=58
  fail=0` (28 selftest cases + the guard's curl/wget additions). The hook-derived rows
  match the real hook's verdicts; the guard-only rows are allowed by the hook (the
  guard's additions). **HELD:** the mirror check — `guard/policy.mjs` (JS) agreeing with
  the hook on every row — is `test/worker-guard.test.mjs`, an `node --test` suite that
  must run on heavy at the exact head (standard §5 forbids running node on this Mac).
- **Mutation check (HELD on heavy):** `test/worker-guard.test.mjs` carries four mutants
  (M1 remove deny list, M2 remove fail-closed, M3 remove tool allowlist, M4 remove
  wrapper stripping); each must fail the suite. Not run here (no node on the Mac).

## 3. Keyless Flynn/Qwen preset

- **Provider/model/effort, no fallback:** launch flags `--model
  "flynn/qwen3.8-27b-thinking" --thinking high` (`docs/cli-reference.md:106,127`); the
  `flynn` custom provider (OpenAI-compatible `baseUrl`, model `qwen3.8-27b-thinking`) is
  declared in `~/.omp/agent/models.yml` (`docs/models.md:22,72-78`). There is no fallback
  model in the preset: a failed `apiKey` command is omitted, so the run fails rather than
  degrading (`docs/models.md:520-532`).
- **No key in manifest/repo/preset/argv/committed config.** The key comes from the host's
  reviewed helper at runtime (env-var name or `!<command>`, `docs/models.md:444,
  520-532`). The manifest contains no key.
- **Per-Mac recipe:** `docs/omp-guard-install-recipe.md` (modelled on
  `pi-guard-install-recipe.md`): paths, sha256 of both pinned guard files, mode 0444, and
  a verify step. **HELD:** the copy to `~/.daintree/ga-shared/handoffs/` is outside this
  repo's folder — a PA step, not done here.
- **Live model/effort check:** the recipe's verify step reads the effective model +
  thinking from OMP's own screen/status, not only the flags. **HELD:** no live screen yet
  (canary pending, §8).

## 4. State, handback and close

- **Working pattern is the grounded label, not a spinner.** OMP's text-terminal working
  row is: a blank row, then the interrupt key glyph (where a spinner would stand), then
  the working label — **no spinner frame** in the working look. The spinner frame is
  drawn only in the *maintenance* look (compaction/retry)
  (`packages/coding-agent/src/ui/styles/dock/working.ts:141-150`: the `maintenance`
  branch reads `theme.symbols.spinnerFrames`; the `else`/working branch draws
  `workingLead` = the key, not a frame). The default working label is `Working…`
  (`…/modes/interactive/working.ts:14`); the label shimmers but renders the full text
  (`packages/tui/src/text/shimmer.ts:53-74` — every grapheme is emitted, only the colour
  tier varies), so `Working…` survives as an intact substring.
- **Why the previous draft's spinner pattern was wrong and is removed.** It (a) used
  braille/arc code points that do not match OMP's real spinner frames
  (`packages/tui/src/term/painters/spinner.ts:13-15`: `braille` = ⣾⣽⣻⢿⡿⣟⣯⣷,
  `starburst` = ✶✸✹✺…, `orbit` = ◜◠◝◞◡…), and (b) would be **unsafe**: the status line
  animates its own frames independently (`packages/coding-agent/src/ui/styles/status/
  status-line.ts:145-146`, `activityFrames`), so a spinner is on screen even while idle —
  a spinner-frame working pattern would false-positive. Standard §1: "Leave a state
  undetected rather than fake it." The working spinner frames are therefore **HELD**
  for a live canary; only the grounded `Working…` label is declared now.
- **Daintree reads working/waiting correctly, prints the done marker, records
  `lastHandback`** — **HELD** (needs one canary with a saved screen, standard §4/§7; §8).
- **No prompt-hint patterns that misread a typed draft (PR #8 lesson).** The manifest
  declares **no** `promptPatterns`/`promptHintPatterns`/`bootCompletePatterns`/
  `titleStatePatterns` — the pane reports "working" from the grounded label and nothing
  else in between. Enforced by `test/prompt-form.test.mjs`
  ("no prompt-hint, boot-complete or prompt patterns are declared (PR #8)") and
  `test/manifest.test.mjs` ("idle screens are NOT detected as working").
- **Close rule matches PR #8 / standard §4:** `skills/operating-omp.md` "Close rule" —
  close only when (a) own launch: exact `terminalId` + incarnation are our own, pane in
  `terminal.list({owned:true})`, closed via `terminal.closeOwned`; and (b) finished: the
  `done` handback token matches our latest send and nothing is pending. Anything else
  goes to the person.

## 5. Tests

- **Offline `node --test` suites exist** for: manifest validation against the schema
  (`test/manifest.test.mjs`, hand-ported from the pinned `plugin.schema.json`);
  detection against fixtures (`test/manifest.test.mjs` + `fixtures/detection-v1.json`);
  guard parity + mutants (`test/worker-guard.test.mjs`); close-gate / prompt-form
  refusals (`test/prompt-form.test.mjs`).
- **HELD — run on heavy at the exact head, twice.** No interpreter runs on this Mac, so
  none of the `node --test` suites have been executed here. The PR must record two heavy
  run ids + counts at the exact head (standard §5/§7). The one signal produced on this
  Mac is the bash+jq parity check (§2), which is not a substitute for the node suites.
- **Mutants caught (HELD on heavy):** M1–M4 in `test/worker-guard.test.mjs`; the PR must
  list which test catches which (standard §5).

## 6. Build, release, catalog

- **`.dntrignore`** keeps evidence (`EVIDENCE.md`), fixtures, tests, guard, docs and
  `node_modules` out of the package; the archive ships `plugin.json`, `icons/omp.svg`,
  `skills/operating-omp.md`, `README.md` only.
- **HELD — deterministic `.dntr` + `SHA256SUMS` + release/tag + catalog PR.** Not built
  here (no SDK/CLI invocation in this pane; standard §6). The build, the two-build
  same-sha256 check, `SHA256SUMS` at the tagged commit, the GitHub release/tag, and the
  `daintree-plugin-catalog` entry all remain.

## 7. Process

- Branch `p8/omp-standard`; commits authored `Jonathan Borduas <10748104+jobordu@users.noreply.github.com>`.
- **HELD — draft PR, heavy pre-run proof, one push after it, Sentinel FINAL + delta review,
  canary on the Pro, `EVIDENCE.md` completeness.** All standard §7 items after the local
  commit are downstream of this handback and remain.

## 8. Every standard line still unproven (HELD)

1. **§2 parity, JS side:** `guard/policy.mjs` agreeing with the hook on all 58 rows —
   `test/worker-guard.test.mjs` — not run (needs node on heavy). (The bash+jq direction
   — real hook vs `cases.tsv` — passed 58/0 here.)
2. **§2 mutation check:** M1–M4 not run (needs node on heavy).
3. **§4 state read / done marker / `lastHandback`:** needs one live canary with a saved
   screen; working spinner frames also held for that canary.
4. **§5 all `node --test` suites:** not run on the Mac; must run on heavy at the exact
   head, twice, run ids + counts recorded.
5. **§6 build/release/catalog:** deterministic `.dntr`, two-build sha256, `SHA256SUMS`
   at the tag, GitHub release/tag, `daintree-plugin-catalog` PR — all pending.
6. **§7 process:** draft PR, heavy pre-run proof + one push, Sentinel FINAL + Codex/council
   delta review, Pro canary (CLI starts with no human prompt; a real small task through
   Flynn; `node`/`pip`/`curl` refused on screen; state+handback read correctly; RSS/CPU
   recorded; pane closed + exit verified).
7. **§3 per-Mac recipe placement:** copy to `ga-shared/handoffs/` (outside this repo) —
   PA step.
8. **Detection idle lines:** `fixtures/detection-v1.json` idle lines are source-derived
   placeholders, not live canary screens; replace on the Pro before release.

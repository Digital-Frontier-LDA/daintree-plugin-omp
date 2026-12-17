---
description: Operate Oh My Pi in Daintree with verified launch, session and close checks.
---

# Operating Oh My Pi

Operate the omp agent this plugin registers. Separate ordinary discovery from the worker gate before you launch, assign, or close anything.

## Discovery and the worker gate

Ordinary discovery is Daintree finding the omp executable by name or by the registered native path and starting the registered agent form. The worker gate is the fail-closed extension the fleet adds to worker launches. A worker launch is always the empty launch driven by the mandatory `agentLaunchFlags`: `--trusted-extension` followed by one separate verified absolute path, and the final `--df-worker-guard-v1`; no `-e` and no `--no-tools`. The witness flag proves nothing about a live session. The guard rules and limitations live in guard/README.md.

## Sessions and assignments

- A fresh launch takes no `--continue` and no explicit session id. A fresh `--session-id` cannot mix with `--continue`, `--resume`, `--session`, or `--restore`: those forms resume a known session and conflict with a new assignment. Humans never supply a conflicting ID; Daintree may assign the one fresh session ID, before the worker flags.
- Resume only by the session id the assignment names, through the registered resume form.
- A quiet pane is not idle. A Working pattern match is ambiguous and never proves state, handback, or blank input, so idle or done stays unproven until the close gate below passes.
- No draft hints. Never pass a draft, hint, or sample prompt, and a handback that is a draft, truncated, or a placeholder fails the close gate.

## Launch and first inspection

- The launch is always the empty guarded launch. No initial prompt, no startup prompt, no ambient model or credentials, and no fallback.
- The worker requires independent confinement; the tool guard is not a sandbox.
- Verify the live version, effective tools, effort, route, and refusal before a separate task send. The model must be flynn/qwen3.8-27b-thinking at thinking high, and the tools must be the guarded allowlist.
- The assignment is the first prompt, sent separately after that verification.

## Handback

- The done handback comes after the work, never inside the launch.
- It must be saved, complete, untruncated, not a placeholder, and token-matched. Its submission token must equal the latest sent or queued assignment token.

## Close gate

Close a worker pane only when every fact below is proven. After the authorized close, confirm both that the pane left the owned inventory and that the process exited; these are post-close confirmations, never preconditions for the close itself. Close through the ownership-enforcing `terminal.closeOwned` where it is available. Where that route is unavailable, ask the human. Never retry a refused close.

- Own launch. Exactly one own launch record for the pane, and the status bound to the same terminal id, incarnation, and spawn time. The handback saved after the spawn.
- Still owned. The pane appears in a fresh `terminal.list({owned:true})` read, with no duplicate records.
- Nothing pending. Every pending flag explicitly false. No unresolved work, question, approval, queued input, typed input, decision, or driver claim.
- Settled state. The agent waits at the prompt, or it is completed with the independent completion proof.
- Saved latest complete done. The handback report is done, complete, untruncated, not a placeholder, token-matched to the latest assignment, and saved after the launch.
- Two unchanged blank editor reads. Exactly two screen reads for the same pane and incarnation, both after the handback, at least 3000 ms apart, an identical nonblank screen, an empty input line, and the editor blank in each. The latest read is at most 5000 ms old at the evaluation.
- Fresh evidence. The evaluation clock is no earlier than the latest read.
- Same launch. Both reads come from the same owned pane launch and incarnation as the handback and its launch record.
- Never close on unknown. Any missing, unknown, invalid, or conflicting fact, including a prior refusal, refuses the close.

The pre-close checks are in tools/close-gate.mjs. After closing, confirm process exit and inventory removal separately.

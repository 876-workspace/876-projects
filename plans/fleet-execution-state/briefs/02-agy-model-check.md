# agy launches that check the account's models

Issue: PROJ-267
Repository: /root/wt/fleet-execution-state (branch fix/fleet-execution-state). Edit only there. Do not commit.
Phase 1 changed how worker exits are recorded; build on it.

Read `AGENTS.md`, then PROJ-267 and its root-cause comment in 876 Projects.

## Problem

The agy4 account has only Gemini 4 Hydrogen models. The `agy4-neon` profile asks for `gemini-4-neon-high`;
agy prints the model list and exits 0 within 3 seconds. `eight76 delegate` only warns that the model is
"not in the known models", the execution stays `pending` forever, the board drops it, and `eight76 cancel`
cannot end it.

## Requirements

1. Profiles that name a model the account cannot serve are refused at launch with a clear error. Find where
   profiles and account models are defined (`eight76 profiles`, `eight76 accounts`); remove or repoint
   `agy4-neon` and any similar profile.
2. `eight76 delegate` checks the account's available models before launching and refuses an unavailable one.
3. A worker that exits with no session and no report moves its execution to `failed` with the exit reason.
4. `eight76 cancel` ends a `pending` execution.
5. Quota display does not show a model family the account cannot use as available.
6. Tests for each rule; run scoped tests and typecheck and report results.

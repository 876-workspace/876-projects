Read /root/parity-brief.md first and follow its rules. Its plan-doc reading is limited to section 6 here. If the disk fills (ENOSPC), commit what you have and report it rather than deleting anything.

Issue: PROJ-130 (read it with `projects_read resource issue`). Worktree: /root/wt-live, branch fix/live-view-outcomes, based on main so it can ship on its own. Run `pnpm generate` first. Migration prefix: 20261031190000, only if a column is truly needed.

Goal: the agent card on Home and `/agents` tells the truth about how each agent ended and keeps attention on live work. The owner likes the current design, so refine it rather than replace it. The owner's words: a worker that failed should not just say "No final report". It should say failed, discontinued or removed, and if it did nothing it should not be prominent.

Start in: `src/features/agents/presence/agent-row.tsx` (line 78 renders "No final report"), `execution-list.tsx`, `adapter.ts`, `live-scope-card.tsx`, `types.ts`; `cli/src/supervisor.ts` and `cli/src/harnesses`; `src/server/modules/agent-sessions`; `sdk/src/agent-work-name.ts`; `docs/architecture/harness-capture-contracts.md`.

## 1. Record why a worker ended (supervisor and server)
- `cli/src/supervisor.ts` knows the exit but leaves `outcome: null`. On exit it should finish the Execution with `outcome` and a short reason. Define a typed `endReason`: `usage-limit`, `auth`, `permission-denied`, `startup-timeout`, `crashed`, `timed-out`, `canceled`, `exited-without-report`, `completed`.
- Classify from what harnesses really emit, read from the worker's captured output: Codex `task_complete.error.message` and its "usage limit" wording; Antigravity stream-json `result.status` with `error` ("Individual quota reached"); Claude rate limit text; a signal or non-zero exit. Unknown stays honest as `crashed` or `exited-without-report`. Store only the category and a short sanitized sentence using `sanitizeActivityText`; never raw output.
- Sub-agents ended through hooks get a reason the same way, where the hook provides one. Add a safe path for `projects_session end` to carry it.
- Investigate and fix the hosted failure where `projects_session end` returned `projects/invalid-response` for stale Executions; the report must say what the cause was, and whether it was the MCP client schema or the server response.
- Old rows with no reason must still read sensibly from existing fields: `outcome`, whether a report exists, duration, activity, and whether a later attempt replaced them.

## 2. Status model for rows (a pure, tested function in the adapter)
Each row gets one status with plain-language label and a tone:
- Working, with the live activity line.
- Needs attention: failed with a reason ("Stopped: usage limit reached", "Stopped: permission denied", "Crashed"), and offered only when not replaced by a later attempt.
- Done: completed, with a report link.
- Done, no report: did real work (duration or tasks or changed paths) but filed none. Only here may the words "No final report" appear, at low emphasis.
- Quiet: "Stopped early" or "Discontinued" for under a couple of minutes, no tasks, no changes, or stale Untitled rows auto-ended by the server. Never amber and never say "finished".
- Superseded: an attempt with a newer attempt on the same Issue.
Do not say "finished" for anything other than a completed outcome. Make sure the "Auto-ended after one hour without server activity" summary reads as Discontinued.

## 3. Grouping and order
- Order: live, needs attention, done, quiet. Stable within a group.
- Superseded attempts and quiet rows collapse into one quiet disclosure row such as "3 earlier attempts" or "2 stopped early", expanding in place.
- Attempts are grouped by Issue, using the existing `attempts` data, without N+1 queries.
- Header counts are truthful: live, attention, done, in plain words. Avoid "0 live · 0 done" with visible rows, and count each row once.
- Hide "Untitled work" when the row has nothing else to say: it goes in quiet. Where a fallback is needed use Issue or task title.
- Fix the parent plan rows too: a worker linked to a task shows its status on that task row, and a finished worker does not keep the task looking active.

## 4. Feel more alive, without new polling
- An honest elapsed time on working rows that updates locally each second or so; respects reduced motion.
- Latest activity line, with age. If live data goes stale, say "No activity for 6 min" rather than asserting it is working.
- A tap target for a failed row reveals the reason and what to do ("Resets at usage limit: resume or retry"), never raw logs.

## 5. Tests and constraints
Table-driven tests of the status function covering each case above, including the exact screenshot case: Codex worker, 0 to 1 minute, outcome null, no report. Component tests for grouping, disclosure, ordering, counts, a11y labels. CLI tests for classifying each harness failure from fixtures you write from the real shapes above. Dark and light, 390px, status never by colour alone, 44px targets, no hover-only actions.

Do not edit `~/.claude`, any harness config, or the installed launcher. Do not launch other agents or CLIs. Do not push or deploy. You run under Antigravity: use your native edit tools, run every command yourself, and report only what you observed. Finish the whole task in focused commits, not a plan. Submit your Execution Report with the `execution.report` workflow, then `projects_session end`.

Verify with: CLI tests, `src/features/agents` and `src/features/home` web tests, agent-sessions server tests, SDK and MCP typecheck, full server tsc, and app tsc, all under the lock from the brief. State plainly that nothing was checked in a browser if so.

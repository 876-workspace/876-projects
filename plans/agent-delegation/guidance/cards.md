# Cards (`projects/cards/*`)

Installs into: the `cards` array in `sdk/src/guidance/seed.ts`. Cards publish automatically on seed. Limit: 120 words for summary plus rules (checked by `guidanceCardSchema`). Triggers live in `sdk/src/guidance/delivery.ts` (`TRIGGER_CARDS`).

Trigger change (Phase 07): add trigger `delegation-started`, fired by the first successful `delegate` call in a session (`mcp/src/card-delivery.ts` `triggerFor`), delivering `projects/cards/delegation`. Keep `session-started-orchestrator` → delegation card. Server-side delivery claims already ensure one delivery per session and digest.

---

## `projects/cards/where-work-goes` (rules updated)

Summary: Put work in the right place.

Rules:

- New deliverable: sub-issue of the current parent. Out-of-scope bug: separate issue and related link.
- Questions and decisions a person must answer: comments. Findings and verification: Execution Report. PR, branch and state: development links and Run fields.
- Several issues toward one result: goal.
- Worker assignments: Briefs. Retries reuse the Brief.
- Time-boxed scheduling: cycle, when enabled. Plan progress: session_update.
- Blocked by other work: blocks relation. Same work: duplicate.

## `projects/cards/delegation` (rewritten)

Summary: Delegate with delegate (a Brief or a task), or launch any agent with "876 brief: <id>" in its prompt. Trust notices and delegation_status, not memory.

Rules:

- Workers start with brief_context and end with a report; you own git and review the diff before accepting.
- Wait with delegation_wait or eight76 wait --any in the background; never poll processes or read worker logs.
- Retry on the same Brief with a continuationNote; create a new Brief only when the assignment changes.
- Suspended routes stay unused until their reset; delegate without a target to get a healthy one.
- Guide: guidance_get("projects/delegation").

## `projects/cards/finish` (rules added)

Summary: Submit an Execution Report before ending the session.

Rules:

- List each check as command, result, and observed, not-run or could-not-run-here.
- Run docs_check on your changed paths first.
- An orchestrator ends only after every child has finished, or after acknowledging each unfinished child with a reason.

## `projects/cards/planning` (rewritten)

Summary: Several Issues toward one result belong under a Goal; create one when none fits.

Rules:

- Write a Plan for non-trivial work and record binding choices as Decisions.
- For Visual Plan representation, see projects/planning-exhibits.

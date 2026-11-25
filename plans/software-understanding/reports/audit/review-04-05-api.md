# Phases 4 and 5: orchestrator review, API services (read in full; web, SDK, MCP, CLI and tests still to read)

1. Blocker. `placeBriefInRun` moves a Brief to another Run without checking for a live attempt. The worker still running in the old Run then fails worker authorization (`brief.runId === grant.runId`) and note attribution, so it loses its own Brief. Authorize and attribute by the attempt's Run and Brief, not by where the Brief sits now; refuse or define the move while an attempt is live.
2. Blocker. The move happens before validation: `createDelegation` before open-decision and limit checks, `joinBriefAttempt` before the closed check, and `resolveScopedBrief` as a side effect of a check. A refused launch or a context read must change nothing. Move inside the transaction that creates the attempt.
3. Blocker. Retry in a new Run is refused for a worker: authorization needs the Brief to be in the grant's Run already, but only the attempt moves it.
4. Blocker. `deleteBrief`: for a phase Brief in a finished Run, `resolveBriefScope` returns no Run, so the mutability check is skipped and a Brief with attempts, reports and history can be deleted. Refuse deletion of a Brief with attempts.
5. Should fix. Setting status `failed` through `updateBrief` now sets `closedAt`, and `isBriefClosedForAttempts` then refuses every retry. The report cascade deliberately leaves it open.
6. Should fix. Child Briefs stay in the old Run when the parent moves; Run pages and worker access split.
7. Should fix. `getBriefContext` takes the Run from any Execution id in the organization without checking that it is an attempt on this Brief or its project.
8. Blocker, confirmed. `delivery.controller.ts` `actorUserId` falls back to the `x-actor-user-id` header for any caller, and the actor now overrides the body, so a delegated worker can author notes and revisions as a person (the plans route limits it to the service role). Accept the header only from a service credential that is not a delegation, at one shared helper, for every caller in the file.
9. Should fix. A phase-only Brief never checks whether its Plan is completed, unlike a Run.
10. Nit. `bodyBudget` may exceed the 2,850 total when headers are long; prove the cap with long titles, objectives, notes and links together.

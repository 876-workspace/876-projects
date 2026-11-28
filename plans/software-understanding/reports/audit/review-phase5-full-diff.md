# Phase 5: orchestrator review of the full diff (e91fd01a..b07d9b62, every file read)

Verdict: not accepted. Read from the diff; items marked CHECK need the surrounding code.

## Must fix
1. `delivery.context-service.ts` RESUME_SECTION_LIMITS.briefBody = 1000: the assignment a worker receives starts with a 1,000-character clip of the Brief body, and nothing says it was clipped or where the rest is. CHECK what the MCP 3,000-character cap then removes. No instruction may be lost silently.
2. `plan-phases.checkpoint.ts` extractMarkdownSection: with the `m` flag, `$` in the lookahead ends the lazy match at the first line end, so only the first line of each recovery section is kept. Tests use one-line sections.
3. Blockers can never be resolved: `resolvedAt` is read everywhere and no service, route, SDK or MCP operation sets it.
4. Data level, size, kind, parent and parent sections can now change under a running worker. They are not in the revision, not pinned in context and send no notice; the tests that refused this were deleted. A lowered data level mid-run is a data-protection defect.
5. D06 and plan section 5: one parentless Brief per phase. The index and code allow one per phase per Run, and `brief-phase-has-brief` says "in this Run". Retries on a new Run must be attempts. Redo the Phase 3 migration part without losing Brief text, reports or executions.
6. Phase-only Briefs: Phase 3 left `projects/brief-run-required` for Phase 5 to open. Nothing in this diff opens it; `getBriefContext` and `updateBrief` still resolve a Run.
7. `addBriefNote`: a revision ID of another Brief is ignored and an unchecked revision number is stored; `authorExecutionId` is unchecked without a Run; signed-in author must win over the body (Phase 4 working tree has this last one).
8. `plan-phases.repository.ts createNote`: caller-supplied `briefId` and `briefRevisionId` are not checked against the phase or project, so a note can attach to a Brief of another project in the organization.
9. Notes do not survive export and import: server continuation notes start with `## Ended:` and the parser splits on every `## `, and exported notes have no source reference, so re-import duplicates them. `listBriefNotes` also adds every note of the phase, so child Briefs export their siblings' notes.
10. `listBriefNotes(..., 30)` takes the newest 30 of any kind; an older continuation or open blocker disappears from the resume context.
11. `recordEndCheckpoint`: an explicit recovery report skips the ended, live and completed checks, so it can write a continuation for a live or completed Execution.
12. `load-brief-detail.ts`: failures of revisions, notes, executions, reports or checks are shown as "none recorded"; checks with no Brief are shown as this Brief's.
13. `updateBrief` syncs decision mentions before the write, outside its transaction; a failed write leaves mentions for text that was never saved.

## Also fix
14. Test-only fallbacks in production code: `repository.x ? ... :` and `prisma.x?.findMany ? ... :`. Fix the mocks.
15. `buildEndCheckpoint` alias: remove (no aliases pre-launch).
16. `selectCurrentBrief` was deleted by name but its logic copied into two callers, one relying on query order. With item 5 there is one Brief per phase.
17. Status `canceled` is still written although the migration says it is gone.
18. Overlap warnings now fire between sibling child Briefs and grandchildren; the sibling case was removed from the test. Restore it.
19. Duplicate phase files are dropped, the first by path winning. CHECK that import never changes or drops the Brief already stored for that phase.
20. `reconcile` now returns candidates it may not have changed. CHECK its callers.
21. `ProjectsOperatorClient` typing change is outside the Brief; justify or revert.

## Not proven
Required: database and import tests for edit after run, two attempts pinned to different revisions, note order, context size, one parentless Brief per phase; browser check. Tests use mocked repositories; tenant isolation is a mock that returns null; the migration test only matches strings.

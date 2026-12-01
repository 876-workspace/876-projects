# Record writing checks

## Summary

Issue, Goal and Brief writes and planning-folder imports now share one record-writing check. It rejects label codes, run notes and file-pointer descriptions, and warns on outcome-claim titles. The regression tests are in place and pass, except seven `issues.test.ts` failures that do not touch this change (see Checks).

## Changes

- Shared check `checkRecordWriting`: `sdk/src/work-lints.ts:256` and later. It returns `TITLE_LABEL_CODE`, `DESCRIPTION_LABEL_CODE`, `RECORD_RUN_DETAIL` and `DESCRIPTION_FILE_POINTER` as errors, and `TITLE_OUTCOME_CLAIM` and `RECORD_MODEL_MENTION` as warnings. `RECORD_RUN_DETAIL` is an error only for a run note: a model or harness name within a few words of an effort level (low, medium, high, xhigh, max), `systemd unit <name>`, or `account`/`model`/`harness`/`unit` followed by `:` or `=` and a value. Any other model, harness or `.service` mention is a `RECORD_MODEL_MENTION` warning, so "Codex usage readings are wrong" is accepted with a warning. Bare "Sol" is matched only directly after Codex or GPT. Each message is one line naming the rule and the handbook page. Briefs may carry run details. `OPEN:` and "Phase N" stay allowed.
- API adapter `validateRecordWriting`: `apps/api/src/platform/record-writing.ts`. It returns `projects/invalid-request` and puts warnings in `writingWarnings`.
- Issues: `apps/api/src/modules/issues/issues.service.ts` (create, update, sub-issue create). Goals: `apps/api/src/modules/work-structure/work-structure.service.ts` (create and update). Briefs: `apps/api/src/modules/delivery/delivery.plan-service.ts:84` (`validateBriefWriting`).
- Plan import: `checkPlanningFolderWriting` and `planImportGoal` in `sdk/src/planning-folder.ts`. The API import (`delivery.plan-import.ts`) and `eight76 plans import` (`cli/src/plans.ts`) both run it before any write and list every violation in one pass.
- Guidance: `sdk/src/guidance/agent-instructions.ts` and `sdk/src/guidance/seed.ts` now say an Issue description states the work in plain words. Brief path, phase number, model and unit go in the Run and Brief.

## Checks

- `cd sdk && pnpm exec vitest run src/record-writing.test.ts src/planning-folder --maxWorkers=1`: 3 files, 65 tests passed. The table covers the real STO strings (all rejected), `Codex Sol high, systemd unit storage-P4.` (rejected), `Codex usage readings are wrong` (warning only), the `titles.md` examples (all accepted) and the outcome-claim warnings.
- `cd apps/api && pnpm exec vitest run` on the issues, work-structure, one-brief and plan-import tests with `--maxWorkers=1`: 296 passed, 7 failed (same seven).
  - Passing: Issue create and update return the error (`issues.test.ts`), Goal create and update (`work-structure.service.test.ts`), Brief create and update (`delivery.one-brief.test.ts`), and plan import returns all violations with no writes (`delivery.plan-import.test.ts`).
  - The 7 failures are in `issues.test.ts`: `retrieve` by id and by identifier, sub-issue create, and four reorder tests. All fail in `liveClaimsForIssues` (`issue-claims/issue-claim.reads.ts:77`), which reaches an unmocked Prisma client ("Can't reach database server at 127.0.0.1:1"). That code path is outside this diff and untouched by it. I did not re-run these tests on a clean HEAD to confirm they already failed there.
- `cd cli && pnpm exec vitest run src/plans.test.ts --maxWorkers=1`: 39 passed. This includes the case where violations in different import batches are reported with zero writes.
- Not run: web, API and SDK typecheck (they exceed host memory, see the typecheck-host-limits note). I did not use `eight76 heavy`, because the eight76 build is stale.

## Known limitations

876 Projects returned no session or Run for this worktree. A context lookup using the local Brief slug returned `projects/project-not-found`. Brief 10 prohibits MCP writes, so this report is local only. Nothing was committed. The Brief 06 changes in the tree were left alone.

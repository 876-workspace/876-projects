## Summary

The installed CLI predates client merge evidence. The current CLI build sends evidence for PR 1107 in a dry run. The server now identifies the failed links call and handles an unusable linked repository when evidence matches. Production completion remains unverified: the assigned command was restricted to dry run and reports 42 open documentation requirements.

## Cause

The production Run is implementing. Read-only database queries found zero development links on INV-274, zero repositories and zero GitHub repository connections in its tenant. The installed `eight76` wrapper uses `/root/wt/agent-tools-main/cli/dist`, whose JavaScript does not contain the merge-evidence warning present in the current build. Its dry run returns unknown PR state; the current build returns `merged (client-gh, merge commit 1e70c640042956e3171082f129b09fab662f9199)`. The evidence indicates the installed CLI sent no merge evidence. The dry run collects one commit; on a real run, code inspection indicates `recordCommit` returns `projects/repository-not-found` before the PR link is created. This call attribution is an inference; the production failure was not rerun without dry-run or with the new diagnostic.

## Fix

Every `linksFailed` assignment now includes its operation and error code. If PR link creation reports a missing repository with matching merge evidence, the links step records a note even when a repository ID was supplied, and avoids reconciling that unusable ID. Without matching evidence the failure remains. Tests cover a missing linked ID, the error diagnostic, and the original no-repository case. The orchestrator must refresh the installed CLI from a current build and resolve the target Run's documentation requirements before completing it.

## Changed files

- `apps/api/src/modules/delivery/delivery.run-finalize.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.run-finalize.test.ts`
- `plans/run-finalize-unregistered-repository/reports/02-finalize-links-real-failure.md`

## Verification

| Check | Result |
| --- | --- |
| Read-only production SQL for Run, issue development links, repositories and GitHub connections | Observed: Run implementing; zero links, repositories and connections. |
| `eight76 run finalize --run imprun_01a243c9b03f745ea61c21b5c77e76bc --pr https://github.com/876-workspace/876/pull/1107 --plan plans/organization-industry-provisioning --dry-run` | Observed: exit 1; output below. |
| `node /root/projects/876-projects/cli/dist/cli.js run finalize --run imprun_01a243c9b03f745ea61c21b5c77e76bc --pr https://github.com/876-workspace/876/pull/1107 --plan plans/organization-industry-provisioning --dry-run` | Observed: exit 1; output below. |
| `eight76 heavy --class check -- pnpm --filter @876/agent-runtime typecheck` | Observed: passed. |
| `eight76 heavy --class test -- pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/delivery` | Observed: failed; 1,478 passed, 12 failed, 167 skipped; failures in accounts, brief context, brief review routes and agent authority inheritance. |
| `eight76 heavy --class test -- pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/delivery/__tests__/delivery.run-finalize.test.ts` | Observed: passed, 31 tests after formatting. |
| `eight76 heavy --class check -- pnpm exec prettier --write apps/api/src/modules/delivery/delivery.run-finalize.ts apps/api/src/modules/delivery/__tests__/delivery.run-finalize.test.ts` | Observed: passed. |
| `docs.check` on the two changed code files | Observed: one module informational and one API overview contract requirement open; shared pages need orchestrator ownership. |
| Full API typecheck | Not run: Brief says it exhausts host memory. |

Installed CLI output:

```text
plan-import: done — Dry run: would import plan folder organization-industry-provisioning (42 item(s)).
decisions: done — Dry run: 13 Decision record(s) would be confirmed.
links: done — Commits linked: 1; PR state: unknown.
docs-check: failed — Unresolved documentation requirements: 42 open.
children: done — No running child executions.
worktrees: skipped — Dry run: 0 removable, 1 remaining.
temp: done — No run-named temp entries found (cleanup applies only to run-named launcher entries).
plan-folder: skipped — Kept plans/organization-industry-provisioning: Run imprun_01a243c9b03f745ea61c21b5c77e76bc is implementing (not completed): PR is not merged (PR state: unknown); complete the Run or merge the PR before finalizing..
receipt: skipped — Dry run: cleanup receipt not written.
```

Current build output:

```text
plan-import: done — Dry run: would import plan folder organization-industry-provisioning (42 item(s)).
decisions: done — Dry run: 13 Decision record(s) would be confirmed.
links: done — Commits linked: 1; PR state: merged (client-gh, merge commit 1e70c640042956e3171082f129b09fab662f9199).
docs-check: failed — Unresolved documentation requirements: 42 open.
issues: skipped — Merge confirmed by client-gh. Dry run: would close INV-274, INV-275, INV-276, INV-277, INV-278, INV-279, INV-280, INV-281; unresolved: none. Left open (named as not delivered): INV-292, INV-283, INV-300.
goals: skipped — Dry run: no Goal evaluated.
sessions: skipped — Dry run: would end 1 open session(s).
children: done — No running child executions.
worktrees: skipped — Dry run: 0 removable, 1 remaining. Merged branch feature/organization-industry-provisioning: no worktree to remove.
temp: done — No run-named temp entries found (cleanup applies only to run-named launcher entries).
plan-folder: skipped — Kept plans/organization-industry-provisioning: Run imprun_01a243c9b03f745ea61c21b5c77e76bc is implementing (not completed): PR is not merged (PR state: merged); complete the Run or merge the PR before finalizing..
receipt: skipped — Dry run: cleanup receipt not written.
```

The Projects API denied reads of INV-274 and its Run and denied the access request; the authorized production SQL read provided the data instead. No production database write or non-dry-run finalize was performed.

# Phases of a Decision

Status: complete

## Summary

876 now knows which phases of a plan a Decision applies to, from the front matter of its file or from the Briefs that name it. A phase lists its Decisions, a Decision lists its phases, and the import names every status word and phase it did not understand. Issues: PROJ-1617. Nothing is committed.

## Cause

Step 8 of the import passed only `{ planId }` to `createScopedDecision`, and the parser knew four status words and dropped all others without a word. Both were confirmed in the code.

## Changes

- `sdk`: `phases` and the status words in `planning-folder.ts`, `phases` on a Decision, on an import item and on a phase of the work context, and the guidance text about Decision files with one example.
- `apps/api`: the import adds and removes only the difference of its `imported` references, in one write. Hand-made references stay. Reads of a phase, the context of a Brief, the work context, the Decision inbox and the Decision record use phases from `phaseId` and from references.
- `cli`: an exported Decision file writes `phases` and, for an open question, `status: open`.
- Web: the phases page lists the Decisions of each phase with the existing chip, and the page of a Decision names its phases.

## Decisions I made

- **A large folder is sent in groups.** The CLI sends Decision files without their Briefs, so the import then reads the stored Briefs of those phases. Without this, a real import of this plan would have lost the links that come from Briefs.
- **One Project.** A new reference from a Decision to a phase of another Project is refused, and a phase never lists a Decision of another Project.
- **A context of one phase** now leaves out a Decision of the plan that names other phases only.
- **A stored Decision** whose file now says open becomes an open question. An import never removes that again, because it would release held work. A person answers the question in 876.
- `D04 of `another-plan`` in a Brief does not count, like a path into another folder.
- `phases: all` is written on export, so that a Brief that names the Decision cannot add a phase.
- The count of accepted files is one problem. The CLI adds up the counts of its groups.

## Files outside the Scope

`delivery.repository.ts`, `delivery.takeover-repository.ts`, the new `delivery.decision-where.ts`, `delivery.work-context-service.ts`, `delivery.serializers.ts`, `delivery.plan-service.ts` (two reads of one Decision), `sdk/src/types.ts`, `sdk/src/work-context.ts`, `cli/src/plans-batches.ts`, `plan-phases-view.tsx` (it draws the phases page), `apps/api/vitest.delivery-db.config.ts` and the tests.

## Links of this plan

Imported into a test database in the groups of the CLI (29 files, 9 groups). No Decision problem. The second import changed no link.

| Decision | Phases | From |
| --- | --- | --- |
| D01 Who may change a session | 1 | Brief |
| D02 No launch without its rules | 4 | Brief |
| D03 Open to-dos stay open in the record | 2 | Brief |
| D04 The daemon owns a worker until it ends | 5 | Brief |
| D05 Approval of a plan | 10, 12, 13 | file |
| D06 Decisions of delivered phases | 11, 12, 13 | file |
| D07 Issues drive the state of a plan | 12, 13 | file |

## Verification

Every test and typecheck ran through `eight76 heavy` on powerhouse. The database was a cluster made for this phase in `/tmp`, in its own network namespace, because another process held port 55438 that the delivery suite requires. Its database is named `delivery_test`, as the suite demands, not with the phase number. It is removed.

| Command | Result | Observed |
| --- | --- | --- |
| `pnpm generate` | Passed | yes |
| `pnpm test:shared` | 1270 passed, 1 failed, 3 empty suites. The same on the unchanged code | yes |
| `pnpm test:api:delivery-db` | 516 passed, 4 failed. Rerun: one was a timeout under load and passed, three fail the same way on the unchanged code | yes |
| `vitest run --config vitest.delivery-db.config.ts decision-phases phase-issues` (in `apps/api`, final code) | 9 passed | yes |
| `vitest run --config vitest.config.ts src/modules/delivery src/modules/plans src/modules/docs src/http` (in `apps/api`) | 2342 passed, 306 skipped | yes |
| `vitest run planning-folder guidance` (in `sdk`) | Passed | yes |
| `vitest run plans` (in `cli`) | Passed | yes |
| `vitest run plan-import-tools` (in `mcp`) | Passed | yes |
| `vitest run --config vitest.config.ts src/features/decisions src/features/projects/plans` | Passed | yes |
| `pnpm --filter @876/projects typecheck` (`sdk`) | Passed | yes |
| `pnpm --filter @876/projects-api typecheck`, with an 8 GB heap | Passed | yes |
| `pnpm --filter @876/agent-runtime typecheck` (`cli`) | Passed | yes |
| `pnpm --filter @876/projects-mcp typecheck` | Passed | yes |
| `tsc --noEmit` (web app) | Passed | yes |
| `eslint` on the changed files | Passed | yes |
| The new tests on the unchanged code | Fail: 20 in `sdk`, 2 in `cli`, 4 of 4 database tests | yes |

The three database tests that fail without this change: `live-records` "answers level 1 of the example within its size", `session-tree` "never keeps a revision when time alone changed the answer", `work-handoffs.settlement` "keeps a finished item finished when the agent reports late". In `test:shared`: `modules.test.ts` "commercializes every Projects module" and the three suites of `fuzz.advanced.test.ts`.

## Known limitations

- No screen was opened in a browser. The two screens are covered by the typecheck and their existing tests only.
- A Brief that names `D05` of another plan in other words than a path or "of `slug`" counts as this plan's D05. `phases` in the file overrides it.
- The MCP import names the folder after the heading of the plan. A Brief that writes the full path of a differently named folder is not counted then.
- The dry run of a new plan lists added phases by number. It writes nothing.

## Repairs from the review

- **Two Decision files with one number.** The first file in path order is imported and the others are reported and left out. A file whose `id` states another number than its name was renumbered, so it goes first. The CLI sends files with one number in the same group, so that the server sees both.
- **Front matter that does not parse.** A Decision file whose block is not a YAML mapping is a problem with its path. The Decision is still imported, without `status`, `phases` or `supersedes` from that block, so links from an earlier import can change until the file is corrected.
- **Open question in the phase list.** The work context says `open` for each Decision of a phase, by the rule that holds work back, and the list shows "Open question" instead of "Proposed".

Each new test fails when its repair is removed. The four changed test files pass: `planning-folder` (56), `plans-batches` (8), `delivery.takeover` (5) and `phases` (4). The typechecks of `sdk`, `apps/api` (8 GB heap), `cli` and the web app pass. The database suites were not run again, and no screen was opened in a browser.

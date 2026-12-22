---
title: Make Run finalize and plan import tell the truth and close what was delivered
---

# Summary

All nine items in the Brief are implemented, with tests. Run finalize now names the
real reasons a Run cannot complete, closes delivered Briefs after a confirmed merge,
and lists what is still open. Plan import no longer creates a second Plan from a
renamed folder without asking, creates Issues with a summary and description, and
reports no changes when nothing changed.

Nothing was committed or pushed. No database migration was needed.

The full test suites of the API, CLI, MCP and SDK packages still have failures.
Apart from daemon timing tests in the CLI, they are the same tests that fail on
`origin/main`. See Verification.

# Changes

## PROJ-1158: finalize blamed a merged pull request

- Cause: the last branch of the "Run not completed" message said the pull request
  was not merged for every other cause. A dry run never set a blocker, so it always
  reached that branch.
- Fix: finalize computes the completion blockers without writing, in dry runs too,
  and prints each one with the command that clears it. It says a pull request is not
  merged only when that is so.

## PROJ-1157: "Confirmed N" Decisions

- Cause: the step counted records that existed.
- Fix: the step counts Decisions by status. When some are proposed and the project
  requires a person to approve them, it says how many and where to approve them.
  Finalize never accepts a Decision.

## PROJ-1159: docs-check did not say what was open

- Fix: each open requirement names the documentation unit or page, the changed file
  that raised it and the call that settles it. The full list is returned as data
  (`documentation` on the finalize result). The text shows the first 10 and the
  number left. Rejected no-impact reasons are listed the same way.

## PROJ-1160: delivered Briefs stayed open

- Fix: after a confirmed merge, finalize completes an open Brief and its step when
  its phase Issue is Done or is delivered by the pull request. `eight76 run finalize
  --complete-briefs <key,key>` completes the named Briefs. Other open Briefs stay
  open and are listed with that command. A Brief with a live worker is never
  completed. Each closed Brief gets a note naming the pull request. A dry run lists
  what would close.

## PROJ-1161: held phases blocked completion

- Fix: new step status `held`. Held steps and their Briefs do not block completion,
  finalize lists them, and launching or delegating a held Brief is refused. A line
  `Held: <reason>` in the first 10 lines of a Brief holds its phase; removing the
  line and importing again lifts it. The status lists and web labels include it.

## PROJ-1155: a renamed plan folder created a second Plan

- Fix: when another active Plan of the same Issue mostly matches the folder's
  Decision, phase and Brief files by number and title, the import stops and offers
  `--continues <planId>` or `--supersedes <planId>`. The CLI and MCP tools accept
  both. Finalize, reconcile and the implementation-start cascade no longer count
  proposed Decisions of a superseded Plan as open. Their status is not changed.

## PROJ-1168: imported Issues had no summary or description

- Fix: an import that creates an Issue takes both from the `## Summary` section of
  `plan.md` (summary of 280 characters at most). Without usable text the import is
  refused and the message says what to add.

## PROJ-1169: an unchanged folder always showed updates

- Causes: the importer read `goalId` from an Issue that is returned with `goal`, so
  the Issue always counted as updated; the Plan body was compared untrimmed against
  a trimmed stored body; and dry runs counted every review as created.
- Fix: all three comparisons are corrected. A dry run names each record it would
  create or update.

## Finalize text

- Messages are shorter and no longer include internal ids, including the two
  "plan folder belongs to another Plan or Run" errors.

# Changed files

- API delivery module: completion, execution service, finalization and recovery
  repositories, managed delegation, plan import, plan reconcile, repository, run
  closeout, run finalize, schemas, status cascade, and their tests.
- New: `delivery.plan-import-continuation.ts`, `delivery.run-finalize-briefs.ts`,
  `delivery.run-finalize-report.ts`.
- API elsewhere: `http/errors.ts` (`projects/brief-held`),
  `modules/plans/index.ts` and `plans.reads.ts` (superseded Plans and folder rename),
  `modules/reviews/reviews.service.ts` (compare an imported review).
- CLI: `plans.ts`, `plans-batches.ts`, `run-finalize.ts`, and their tests.
- MCP: `plan-import-tools.ts`.
- SDK: `contracts.ts`, `delivery-enums.ts`, `index.ts`, `planning-folder.ts` and its
  test, `types.ts`.
- Web: `phase-timeline.tsx`, `run-detail-panels.tsx`, `timeline-model.ts`.

# Verification

Tests ran with the delegated `PROJECTS_*` environment variables unset. The
comparison is against a temporary copy of `origin/main`, removed afterwards.

| Check | Result | Observation |
| --- | --- | --- |
| API finalize, completion, closeout, cascade, plan-import, plan-reconcile and module-boundary tests | 319 passed, 2 failed | Both failures are module-boundary tests that also fail on `origin/main`. |
| API full suite | 90 failed, 7644 passed, 467 skipped | The same 90 tests fail on `origin/main`. Run before the last change, which only reworded two finalize messages. |
| `cli` run-finalize and plans tests | 97 passed | Observed. |
| `cli` full suite | 85 failed, 2383 passed | `origin/main` failed 80. Five daemon timing tests failed only on this branch under heavy machine load; each passed when run alone, on both copies. |
| MCP full suite | 17 failed, 1238 passed | The same 17 tests fail on `origin/main`. |
| SDK full suite | 2 failed, 2939 passed | `knowledge-files` and `product` tests; both also fail on `origin/main`. |
| Typecheck: api, cli, mcp, sdk | Passed | The api typecheck needs `NODE_OPTIONS=--max-old-space-size=8192`; it ran out of memory without it. |
| Typecheck: web app (`tsc --noEmit`) | Passed | Observed. |
| ESLint on changed files | 1 error, warnings | The error (`delivery.run-finalize.ts`, run status check) and the two API warnings checked are also on `origin/main`. The warnings in cli and sdk files were not compared. |
| Prettier | Done | Files already formatted on `main` were formatted in full; in the others only the changed lines were. |
| Live service or browser check | Not run | The Brief forbids starting servers and changing live data. |

# Deviations

- The held-status code was written before its tests. The new tests were then run
  against `origin/main` and failed there.
- The Brief gives no wording for new messages or option descriptions. Plain drafts
  are marked `TODO(guidance)` for the owner to replace.
- One hunk in `delivery.status-cascade.ts` was left unformatted because Prettier's
  range mode produced invalid code for it.
- Two expected messages in the finalize tests changed because item 9 changes the
  text.

# Known limitations

- Automatic closing needs phase Issue links. Plan import does not create them, so an
  imported plan without linked phase Issues needs `--complete-briefs`.
- If a Run completes while phases are held, the Plan completes and the Run can no
  longer be imported again, so lift a hold while the Run is open.
- `--supersedes` leaves the old Plan's Run open. In an import sent in several
  batches, the old Plan is superseded after the first batch.
- The help text in `cli/src/cli.ts` does not list the new options. The Brief limits
  edits there to lines that pass options, and none were needed.

# 876 problems

- At the end of the work, `docs.check`, `execution.report` and `projects_session end`
  were each refused because the delegation credential was no longer valid. The
  documentation check has not run, this report is not filed in 876 Projects, and the
  session was not ended.
- At the start, the project and Run sections of `projects_context` were unavailable to
  the delegated credential, and a `projects_session` update returned `stalled`.

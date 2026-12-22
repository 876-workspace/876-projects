# Make Run finalize and plan import tell the truth and close what was delivered

Phase 3 · Issue PROJ-1160 · Also delivers PROJ-1155, 1157, 1158, 1159, 1161, 1168, 1169

## Objective

One finalize either completes a delivered Run or names each blocker and the command that clears it. Plan imports leave no stray or empty records.

## Current code

- `apps/api/src/modules/delivery/delivery.run-finalize.ts`: Decisions step about lines 220 to 360, docs-check about 625 to 690, completion about 720 to 800, `runNotCompletedBlocker` about 875 to 886.
- `delivery.completion.ts`: `resolveResultCompletionBlockers` builds the blocker list (briefs, tasks, checks, criteria, steps); `isOpenCompletionBriefStatus` counts `ready`, `dispatched` and `running`.
- `delivery.run-closeout.ts`: `closeDeliveredIssues` and `classifyIssueKeys` decide which Issues a pull request delivers.
- `delivery.status-cascade.ts`: how Briefs, steps, Runs and Plans move.
- `delivery.plan-import.ts`: Issue creation about line 1121, Decisions about 1975 to 2200. `delivery.plan-reconcile.ts` counts open Decisions.
- CLI: `cli/src/run-finalize.ts`, `cli/src/plans.ts`. Step statuses: `STEP_STATUSES` in `sdk/src/delivery-enums.ts`.

## Requirements

1. **PROJ-1158.** The last branch of `runNotCompletedBlocker` says "PR is not merged" for every other cause. In a dry run nothing sets `completionBlocker`, so a merged pull request is blamed. Compute the real blockers without writing, in dry runs too, and print them. Say a pull request is not merged only when that is so.
2. **PROJ-1157.** The Decisions step says "Confirmed N" when the records merely exist. Report counts by status instead. When some are proposed and the project requires a person to approve (`retrieveDecisionApproval`, `delivery.decision-approval.ts`), say how many need approval and where to do it. Finalize must never accept Decisions itself.
3. **PROJ-1159.** The docs-check step lists every open requirement: the documentation unit or page, the changed file that raised it, and the exact command or call that settles it. Return the full list as data; the text shows the first 10 and the number left. List rejected no-impact reasons the same way.
4. **PROJ-1160.** On a confirmed merge, complete an open Brief and its step when its phase Issue is already Done or is delivered by this pull request. Add `--complete-briefs <key,key>` to `eight76 run finalize`, passed to the API, for Briefs without a phase Issue. Any other open Brief stays open and is listed with that command. Never complete a Brief that has a live worker. Record on the Brief that the merge closed it. A dry run lists what would close.
5. **PROJ-1161.** Add the step status `held`. A held step and its Briefs never block completion, and finalize lists them. Launching a held Brief is refused with a clear message. In a planning folder, a line `Held: <reason>` within the first 10 lines of a Brief holds its phase; removing the line and importing again lifts it. Update every exhaustive list of step statuses, including the web labels.
6. **PROJ-1155.** Renaming a plan folder and importing it with the same Issue creates a second Plan and leaves the first one's Decisions open. When the import finds another active Plan for the same Issue whose Decision, phase and Brief files match by number and title for the most part, stop and offer two options: `--continues <planId>` (keep that Plan and take the new folder name) or `--supersedes <planId>` (new Plan; the old one is superseded). Reconcile and finalize do not count proposed Decisions of a superseded Plan as open. Superseding a Plan must not mark its Decisions accepted.
7. **PROJ-1168.** An import that creates an Issue sets its summary (280 characters at most) and description from the plan's Summary section. With no usable text, refuse with a message that says what to add.
8. **PROJ-1169.** Import a folder, then run the dry run again with no change: it reports no changes. Find which record always counts as updated and fix the comparison. A dry run also names each record it would change.
9. Finalize text for people: short sentences, no internal ids unless a command needs them.

## Out of scope

`cli/src/cli.ts` beyond the lines that pass new options, `apps/api/src/modules/agent-sessions/`, `mcp/src/gateway/context.ts` and `mcp/src/handlers.ts`; other workers edit them. No database migration: step status is a text column.

## Verification

Tests for each numbered item. One test must copy the CRM case: a merged pull request, 13 open Briefs of which 10 have delivered phase Issues, three held phases and a superseded Plan with 17 proposed Decisions. Run the finalize, completion, closeout, cascade, plan-import and plan-reconcile tests, `cli/src/run-finalize.test.ts`, the plans command tests, and typechecks of api, cli and sdk.

## Constraints

- Work only in `/root/wt/proj-repairs-p3` on branch `fix/run-finalize-and-plan-import` (already checked out, dependencies installed). Edit and report; the orchestrator commits, pushes and merges.
- Reproduce each defect in a failing test before you change the code.
- Pre-launch: replace wrong code outright. Add no compatibility layers or version fields.
- Leave generated files alone unless the package script regenerates them. Do not start servers, deploy, or call the live service to change data. Do not start other agents.
- Run changed test files with `pnpm --filter <package> exec vitest run <files>`, one command at a time. Packages: `@876/projects-api`, `@876/projects-mcp`, `@876/agent-runtime` (cli), `@876/projects` (sdk). Typecheck each package you changed with `pnpm --filter <package> typecheck`; build the sdk first if types look stale.
- If a test fails, check whether it also fails on `origin/main` and record the result. Never delete or weaken a test to make it pass.
- Finish every item without stopping to ask. If one can't be done, finish the rest and say why in the report.
- Write plain English in text people read: full sentences, no internal nicknames.

## Deliverables

The changes, and `plans/agent-and-fleet-defect-repairs/reports/03-run-finalize-and-plan-import.md` with: Summary, Changes (one entry per Issue with cause and fix), Changed files, Verification (table), Deviations, Known limitations.

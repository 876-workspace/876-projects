Target: new page. No existing page found for this subject.
Unit key: `how-to:cli/finalize-a-run`. Kind: `how-to`.
Summary: Finalize a Run after its pull request merges, read what blocks completion, and close the Briefs the merge delivered.

# Finalize a Run

Run finalize records what a Run delivered, closes what the merge delivered and completes the Run.

```sh
eight76 run finalize [--run <id>] [--pr <url>] [--plan <folder>] [--complete-briefs <key,key>] [--remove-plan-folder] [--dry-run]
```

Pass `--run`, `--pr` or both. Without `--run`, the Run of the calling session is used. Running it again is safe. Start with `--dry-run`: it writes nothing, names the Briefs that would close and lists what would block completion.

## The merge must be confirmed

The merge is confirmed when GitHub reconciliation reports the pull request as merged, or, when GitHub gives no state, when `gh` on your machine shows it merged. A merge that is only stored is not enough. Without a confirmed merge, no Issue, Goal or Brief is closed and sessions stay open.

## Why a Run is not completed

The message gives the actual reason and, for each blocker, how to clear it.

| Blocker             | How to clear it                                                                      |
| ------------------- | ------------------------------------------------------------------------------------ |
| Open Briefs         | `eight76 run finalize --run <id> --complete-briefs <key,key>` for the delivered ones |
| Running workers     | `eight76 cancel <executionId>`                                                       |
| Checks              | Pass or waive each one (`verification` update)                                       |
| Acceptance criteria | Pass or waive each one on the Issue page                                             |
| Run steps           | Finish or cancel each one (`run_step` update)                                        |
| Documentation       | Settle the requirements listed under `docs-check`                                    |

## Which Briefs close

After a confirmed merge, finalize completes an open Brief and its step when every Issue of its Plan phase is Done or is delivered by the pull request. It also completes the Briefs named with `--complete-briefs`. Every other open Brief stays open and is listed with the command that closes it.

A Brief with a running worker is never completed, and neither is a held Brief. Each closed Brief gets a note naming the pull request.

A phase with no linked Issue proves nothing, so its Brief has to be named. Importing a plan folder does not create phase Issue links.

## Held phases

A held phase and its Briefs do not block completion. Finalize lists them as on hold. Lift a hold while the Run is still open: once a Run completes, its Plan completes and the Run can't be imported again. See "Import a plan folder" for how to hold a phase.

## Decisions and documentation

Finalize counts Decisions by status. It never accepts a Decision. When some are still proposed, it says how many and where a person approves them. Proposed Decisions of a superseded Plan are not counted.

Open documentation requirements are listed with the page, the changed file that raised each one and the call that settles it. The text shows the first 10 and how many are left. The `documentation` field of the result holds the full list.

## Sources

- `apps/api/src/modules/delivery/delivery.run-finalize.ts`
- `apps/api/src/modules/delivery/delivery.run-finalize-briefs.ts`
- `apps/api/src/modules/delivery/delivery.run-finalize-report.ts`
- `apps/api/src/modules/delivery/delivery.completion.ts`
- `cli/src/run-finalize.ts`

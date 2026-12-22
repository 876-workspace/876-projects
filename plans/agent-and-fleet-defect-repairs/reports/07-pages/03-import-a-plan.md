Target: new page. No existing page found for this subject.
Unit key: `how-to:cli/import-a-plan-folder`. Kind: `how-to`.
Summary: Import a plan folder, continue or supersede a Plan after a rename, and hold a phase.

# Import a plan folder

```sh
eight76 plans import <folder> --project <id|key> [--issue <key>] [--goal <key|name>] [--prefer repo|876] [--continues <planId> | --supersedes <planId>] [--dry-run]
```

`--dry-run` names each record the import would create or update. Importing an unchanged folder reports no changes. The `plan.import` operation of the MCP server accepts `continues` and `supersedes` too.

## When the import creates the Issue

With no `--issue` and no earlier Run, the import creates an Issue. Its summary and description come from the `## Summary` section of `plan.md`. Without usable text the import is refused.

## A renamed folder

If a folder is new to 876 but most of its Decision, phase and Brief files match another open imported Plan of the same Issue by number and title, the import stops and names that Plan. Choose one:

- `--continues <planId>` keeps that Plan under the new folder name. The Plan must be an open imported Plan.
- `--supersedes <planId>` creates a new Plan and marks the old one superseded. A completed Plan can't be superseded.

Pass only one of the two. Superseding is the last thing the import does, so a failed import leaves the old Plan open. When an import is sent in several batches, the old Plan is superseded after the first batch. The old Plan's Decisions keep their status, and its Run stays open.

## Hold a phase

Add a line near the top of the phase's Brief:

```text
Held: waiting for the pricing decision
```

The line must be in the first 10 lines and outside a code block. Importing sets the phase's Run step to `held`, and the output says `Held: <reason>`. Launching or delegating a held Brief is refused.

To lift the hold, remove the line and import again, which sets the step back to planned and prints `Hold lifted.` You can also set the step to ready. An import leaves a hold that was set by hand in place.

## Sources

- `apps/api/src/modules/delivery/delivery.plan-import.ts`
- `apps/api/src/modules/delivery/delivery.plan-import-continuation.ts`
- `apps/api/src/modules/delivery/delivery.execution-service.ts` (`projects/brief-held`)
- `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`
- `sdk/src/planning-folder.ts` (`briefHeldReason`, `planIssueText`)
- `cli/src/plans.ts`
- `mcp/src/plan-import-tools.ts`

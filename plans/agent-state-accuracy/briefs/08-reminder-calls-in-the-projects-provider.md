# Reminder calls in the Projects provider

Issue: PROJ-1446. Report: `reports/08-reminder-calls-in-the-projects-provider.md`

## Objective

Finish Phase 7, which stopped when its account ran out, and give the 876 side of the connection what it needs. Both releases wait for this. Read `briefs/07-projects-reminders-on-the-new-work-contract.md` first: its requirements and cases apply. Follow `guidance/01-worker-rules.md`. Never run `eight76 check --changed` or a full suite, whatever the launch prompt says.

## Scope

- `apps/api/src/modules/calendar`
- `apps/api/src/modules/automation`
- `apps/api/src/providers/work`
- `apps/api/prisma`
- `sdk/src/host-contracts/work.ts`
- `sdk/src/shared/work/types.ts`

A second checkout belongs to you too: `/root/wt/cal-14`, the 876 repository on branch `fix/projects-provider-reminders`. There, change `packages/projects-provider-876`, `packages/projects-hosted` and `vendor/projects-sdk`, and nothing else.

## Today

The last commit in your folder holds the work of Phase 7. It was read by the orchestrator: the design is accepted. Nothing was run. Known faults:

1. `remindersCreateArgsSchema` in `sdk/src/host-contracts/work.ts` became `z.tuple([z.string()])`. The input is missing. Read the whole file against the resource of the provider: the edit was cut off there.
2. `packages/projects-provider-876/src/providers/work/resources/reminders.ts` in 876 takes no caller on `retrieve`, `update`, `delete` and the three `recurrence` calls, and knows no `callerService`, `callerResources` or `actingUserId` in a list. `events.ts` and `caller.ts` beside it are the pattern.

## Requirements

1. Repair what the cut-off edit left, and finish what Brief 07 asks and the commit lacks.
2. The provider sends the caller as the Work service reads it in `apps/work-api/src/http/caller.ts`. `packages/projects-hosted` follows if it has the same resource.
3. `vendor/projects-sdk` in 876 is packed again from your Projects checkout, as commit `3e87cf0c10` did it.
4. Every reminder call runs against the real Work service of the 876 checkout, on a scratch database on 127.0.0.1:55439, through the provider as Projects uses it: create, list, retrieve, change, repeat, clear, delete, and the retry after a moved due date. Use made-up settings. If Core is needed to accept the credential, use the test authenticator of Work and say so.
5. The event calls that exist today still pass the same way.

## Cases to test

Those of Brief 07. Add one for the provider: each reminder call names its person or its record.

## Verification

In Projects: the changed tests, the database test, the typechecks of `sdk` and `apps/api`. In 876: the tests and typechecks of `packages/projects-provider-876` and `packages/projects-hosted`. Put the output of the run against the real Work service in the report.

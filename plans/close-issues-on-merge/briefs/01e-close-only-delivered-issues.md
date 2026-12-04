# Close only the Issues this pull request delivers

Issue: PROJ-323
Repository: /root/wt/close-on-merge (branch fix/close-issues-on-merge). Edit only there. Do not commit. Do not start other agents or processes. Do not remove or change files outside the scope below.

## Current state

The working tree already holds the close-on-merge work (23 files, uncommitted). Keep it. Read `plans/close-issues-on-merge/reports/01c-delivered-keys-only.md` for what is done.

## Problem

Finalize over-closes Issues:

1. Phase Issues: `apps/api/src/modules/delivery/delivery.run-closeout.repository.ts` (around lines 14-29) closes every phase Issue of the Run's plan. A partial merge must close only the phases this pull request delivers. Phases it does not deliver stay open.
2. Parent and umbrella keys: `apps/api/src/modules/delivery/delivery.run-closeout.ts` (around lines 63-70 and 114). A key on a line like `Parent: X`, `Part of X`, `Depends on X` or `Refs X` closes X. Those keys must stay open.

## Required outcome

1. A phase Issue closes only when its key is named as delivered by the pull request title or body. A phase named in a not-delivered line, or not named at all, stays open.
2. Keys after `Parent`, `Part of`, `Depends on`, `Refs`, `Related`, `See`, `Blocked by` stay open, as do keys under the existing not-delivered headings and labels.
3. The Run Issue still closes. Keys named as delivered still close.
4. Keys inside code fences, inline code, URLs and quotes do not count as delivered.
5. Add tests in `apps/api/src/modules/delivery/__tests__/delivery.run-closeout.test.ts` for each rule above, including a partial-merge case where one phase is delivered and two are not.

## Checks (run one at a time, in the foreground)

- `pnpm --dir apps/api exec vitest run src/modules/delivery/__tests__/delivery.run-closeout.test.ts`
- `pnpm --dir apps/api exec eslint src/modules/delivery/delivery.run-closeout.ts src/modules/delivery/delivery.run-closeout.repository.ts`

Request at most 3 GB: `eight76 heavy --class test --memory 3g --max-wait 8m -- <command>`. If the queue holds you more than 8 minutes, stop and report that the check did not run. Do not start background monitors.

## Report

Write `plans/close-issues-on-merge/reports/01e-close-only-delivered-issues.md`, under 300 words: each required outcome done or not done with file:line, each check with its exact command and result, and anything you could not do.

# Key ranges in the Issues line of a pull request

Issue: PROJ-1498. Report: `reports/01-key-ranges-in-the-issues-line.md`

## Objective

Finalize closes every Issue of a range such as "INV-834 to INV-877".

## Scope

- `apps/api/src/modules/delivery/delivery.run-closeout.ts`
- the test file beside each of them

## Current code

- `classifyIssueKeys(body)` splits the line that starts with "Issues:" at commas and takes the first key of each part. It stops at the first part without a key.
- "INV-737, INV-834 to INV-877" gives INV-737 and INV-834.

## Requirements

1. A part of the form `KEY-a to KEY-b` gives every key from a to b, both included. Accept "to", "-", "–" and "through" between two full keys, with spaces around them.
2. Both keys must have the same prefix, b must be greater than a, and a range holds at most 200 keys. Otherwise return only the first key of that part, as today.
3. Text after a complete range is ignored, as text after a key is today.
4. Order and removal of duplicates stay as they are.

## Tests to write

- "Issues: INV-737, INV-834 to INV-836" gives four keys.
- "INV-5 to INV-3" and "INV-1 to CRM-3" give only the first key.
- A range of 201 keys gives only the first key.

## Verification

`pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.run-closeout --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.

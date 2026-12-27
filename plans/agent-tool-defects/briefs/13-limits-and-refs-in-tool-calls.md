# Limits and refs in tool calls

Issue: PROJ-1464. Report: `reports/13-limits-and-refs-in-tool-calls.md`

## Objective

A limit above the maximum and a misplaced `ref` no longer cost a second call.

## Scope

- `mcp/src/gateway/read.ts`
- `mcp/src/gateway/write.ts`
- the test file beside each of them

## Current code

- `limit: z.number().int().min(1).max(50)` in `read.ts` line 69 refuses 80.
- In `projects_write` an item is `{ ref, input }`. Some operations read the target from `input`, others from `ref`: `issue_comment.create` with `{ ref: "PROJ-1", input: { body } }` is refused, and `{ input: { ref: "PROJ-1", body } }` works.

## Requirements

1. Accept any whole number from 1 for `limit` in the schema. Use at most 50, and add the line "limit 80 is above the maximum; 50 used." to the text of the answer.
2. In `projects_write`, when an item has `ref`, the operation has a field named `ref` in its input schema and `input.ref` is missing, copy the `ref` into `input`. When both are given and differ, refuse with "ref and input.ref name different records."
3. The shape of the tools that a client sees changes only in the description of `limit`: "Default 10, at most 50." Correct the fixture of the tool list when its test asks for it.
4. Nothing else of the Issue is part of this Brief.

## Tests to write

- `limit: 80` answers with 50 rows at most and the line.
- A comment with `ref` beside `input` reaches the operation with that ref.
- Two different refs are refused.

## Verification

`pnpm --filter @876/projects-mcp exec vitest run src/gateway/read src/gateway/write --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.

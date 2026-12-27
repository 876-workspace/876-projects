# Key as a field of an Issue

Issue: PROJ-1488. Report: `reports/06-key-as-a-field-of-an-issue.md`

## Objective

Asking an Issue list for `fields: ["key"]` gives the key of each Issue.

## Scope

- `mcp/src/gateway/projection.ts`
- `mcp/src/gateway/read.ts`, only to pass the resource on if needed
- the test file beside each of them

## Current code

- An Issue has `identifier`, not `key`. Its `type`, `state` and `goal` have a `key`.
- `selectFields` looks for a name in nested records when a record has none, so `fields: ["key"]` returns the keys of type and state for each row and no Issue key. `unknownFields` finds the same nested names, so nothing is reported.

## Requirements

1. For the resource `issue`, read `key` in `fields` as `identifier`, before anything is selected. The answer uses the name `identifier`.
2. A dotted name such as `state.key` stays as it is, and so does `key` for every other resource.
3. Do not change how nested names are found for other names.

## Tests to write

- `fields: ["key"]` on a list of two Issues gives two identifiers and no `type`, `state` or `goal`.
- `fields: ["state.key"]` is unchanged.
- `fields: ["key"]` on Goals still gives the key of the Goal.

## Verification

`pnpm --filter @876/projects-mcp exec vitest run src/gateway/projection src/gateway/read --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.

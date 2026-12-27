# Dry run of a new Issue

Issue: PROJ-1475. Report: `reports/08-dry-run-of-a-new-issue.md`

## Objective

A dry run of `issue.create` refuses an unknown type and a Goal of another project, as the real call does.

## Scope

- `mcp/src/gateway/write.ts`
- one new file `mcp/src/gateway/dry-run-checks.ts`
- the test file beside each of them

## Current code

- With `dryRun: true` and no native flag, `write.ts` near line 379 only calls `deps.registry.validate(op.id, input)`, which checks the shape.
- The real call resolves `type` and `goal` in the handler of `issue.create`. Find it with `grep -rn "work-item-type\|resolveType" mcp/src/handlers.ts mcp/src/gateway/resolve.ts`. It answers: type "enhancement" does not exist. Types: feature, task, subtask, bug.

## Requirements

1. In a dry run of `issue.create`, after `validate` succeeds, look up the type, and the Goal in the project of the Issue, with the same functions the real call uses. Do not write a second copy of their rules or texts.
2. When one is refused, the item is refused with the same code and text as in the real call.
3. Only reads. A dry run never writes.
4. When the lookup itself fails (network), answer ok with the note "type and goal were not checked".
5. Other operations are unchanged.

## Tests to write

- Unknown type: `ok: false` with the text of the real call.
- Goal of another project: `ok: false`.
- A valid Issue: `ok: true`, and no create call was made.

## Verification

`pnpm --filter @876/projects-mcp exec vitest run src/gateway/write --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.

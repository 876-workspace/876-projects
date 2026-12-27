# Holder in place of claim in shown text

Issue: PROJ-1508. Report: `reports/02-holder-in-place-of-claim-in-shown-text.md`

## Objective

People and agents read who holds an Issue. The word claim is gone from what they see about Issues.

## Scope

- `cli/src/daemon/fleet-command.ts`, `cli/src/daemon/path-index.ts`, `cli/src/claim-command.ts`, `cli/src/claim-context.ts`
- `sdk/src/issue-list-filters.ts`, `sdk/src/path-claims.ts`
- `mcp/src/claim-tools.ts`, and `mcp/src/__fixtures__/tool-surface.json` when its test asks for it
- their tests

## Current code

Shown texts, found with `grep -rnE "claim" cli/src sdk/src mcp/src`:

| File | Text | New text |
| --- | --- | --- |
| `fleet-command.ts` near 432 | the line starts with `claim PROJ-12` | starts with `held  PROJ-12` |
| `path-index.ts` 204, 208, 212 | "is no longer claimed", "is not claimed", "is still claimed" | "is no longer held", "is not held", "is still held" |
| `claim-command.ts` 207 | "is still claimed after" | "is still held after" |
| `path-claims.ts` 169 | "is claimed" | "is held" |
| `issue-list-filters.ts` | "Has a live agent claim." | "Held by a live session." |
| `claim-tools.ts` | "Share a claimed Issue: ..." | "Share an Issue another session holds: ..." |

## Requirements

1. Change the texts of the table, and any other shown text that calls the hold of an Issue a claim.
2. Do not rename a command, flag, field, route, tool, error code, function or file. `eight76 claim`, `eight76 wait --on claim`, `claimed` and `issue.claim_or_create` stay.
3. Do not touch: claims in a text or a plan ("outcome claims"), the claim of an account, a machine, a team, a Billing job or a release.

## Tests to write

None. Correct the texts that existing tests expect.

## Verification

The changed test files, and `pnpm --filter @876/projects-mcp exec vitest run src/gateway --maxWorkers=2`. Read `plans/agent-tool-defects/guidance/worker-rules.md` first.

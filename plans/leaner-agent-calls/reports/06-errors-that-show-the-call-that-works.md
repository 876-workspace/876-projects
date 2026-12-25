# Corrected calls in error answers

Status: final. Brief `impbrf_01a2acda2aab74a7b7867d4a5319396d`. Changes are uncommitted in `/root/wt/lac-11a`.

## Summary

A refused input now answers with at most five problem lines, then `Try: <tool> <call>` or `Shape: projects_describe …`, without the input schema. An unknown filter name on `issue` list went from 2,688 characters (the Brief's figure) to 267 of text and 328 of data. Reads with one meaning run and say so.

**The published search field is `search`, not `q`**, so reads are corrected to `search` and say `Read as issue list with search.` The handler still sends `q` to the API.

## Changes

- New `mcp/src/gateway/corrections.ts`: `correctedCall`, the read table, and the error shape.
- `lenient.ts`: failures are recorded one problem at a time. Lists show at most 12 names. Secret values are not echoed.
- `closestField` also matches one-edit typos (`statsu`), and no longer prefix-matches names under three characters.
- `registry.ts` no longer appends the schema. `messages.ts` caps the resource, action and workflow lists.
- `handlers.ts`: Goal search works without a Project. An unknown Issue type lists the workspace types.
- No API change. `/goals/all` already takes `q` and filters by the projects the caller may read (`goal-list.repository.ts`).

## Deviations

- `write.ts` and `workflow.ts` are outside the listed scope. They add the corrected call, which must keep `dryRun`, `confirm` and `idempotencyKey`. `resolve.ts` needed no change.
- A refused one-item dry run now answers with the refusal itself, not the dry-run table.
- Old tests changed:
  - `operations/registry.test.ts`: the "schema on the first invalid input only" case now expects no schema.
  - `agent-session-tools.test.ts`: expects the `Shape:` line in place of `Input schema:`.
  - `lenient.test.ts`: expects at most 12 allowed names and `and N more`.
  - `gateway/describe.test.ts`: no longer expects `get` first in the action list.
  - `metric-tools.test.ts`: `windw` is now corrected to `window`, so the refusal case uses `colour`.
  - `gateway/sizes.test.ts`: removed `it.fails` from the phase 6 case.
- `security.test.ts` is unchanged.
- The redaction rule also covers `idempotencyKey` over 20 characters: a `try` shows `<value>` for it, and the agent has to fill it in.
- New agent-facing wording in `messages.ts` and `lenient.ts`, and the changeset, need the orchestrator's approval.

## Verification

All commands ran in `/root/wt/lac-11a` on the final code.

| Command | Result | Observed |
| --- | --- | --- |
| `pnpm exec vitest run --testTimeout=30000` in `mcp` | Passed: 131 files, 1162 tests, 5 expected failures | Yes |
| `pnpm typecheck` in `mcp` | Passed | Yes |
| `pnpm exec eslint` on the changed `.ts` files | Passed | Yes |
| `pnpm exec prettier --check` on the changed files | `describe.test.ts` and `write.ts` warn, only on lines this change did not touch | Yes |
| Calls against a real API and database | Tests mock the operator SDK and fetch | Not run |
| API Goal tests | The API was not changed | Not run |
| `docs.check` workflow | Refused: "project is outside the authorized scope" | Not run |

## Known limitations

- A batch write with several items gets problem lines and `Shape:`, but no `try`.
- Errors in a gateway tool's own arguments, such as an unknown top-level key on `projects_read`, keep their old form, with no `try` or `Shape:`.
- API and record-check errors are not shortened, so the 600-character limit covers refused input, unknown names and the unknown-type error only.
- A union field still says `expected a valid value (Invalid input), e.g. "value"`, as for `priority` on `issue` list.
- The unknown-type message is added for `issue` create and update, not `issue.claim_or_create` or capture promotion.

## Documentation

Not published. `docs.check` is outside this worker's scope. The rules to record are the read correction table (D03), the error shape and the 600-character limit.

## Follow-up

- Orchestrator: review the diff, approve the wording, publish the documentation and commit.

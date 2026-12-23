# Handoffs with no recorded creator in the Mine filter report

## Summary

With Mine selected on the Agents page, a handoff with no recorded creator is shown, and `AGENTS.md` names `876-workspace/876-projects` as the source of truth.

## Changes

- `filterHandoffs` gives a handoff with no `createdByUserId` to the viewer, as `groupSessionsByUser` does for sessions.
- Five filter cases and one Agents page case. One existing expectation is corrected.
- The first three sentences of `AGENTS.md` are replaced.

## Changed files

- `AGENTS.md`
- `src/features/agents/handoffs/handoff-status.ts`
- `src/features/agents/handoffs/handoff-status.test.ts`
- `src/features/agents/agents-page.handoffs.test.tsx`

## Verification

| Check | Result |
| --- | --- |
| `pnpm exec vitest run --config vitest.config.ts src/features/agents` | 412 passed in 31 files |
| New tests against the old filter | 3 failed, as expected |
| `pnpm exec tsc --noEmit` | No errors |
| `pnpm exec eslint src/features/agents` | No errors |
| Browser check | Not run |

## Deviations

None.

## Known limitations

- The documentation pages for this work are phase 5.

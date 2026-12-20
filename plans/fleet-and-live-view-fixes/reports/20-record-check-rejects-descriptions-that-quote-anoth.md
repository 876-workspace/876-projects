# Record check rejects descriptions that quote another agent's model: report

Issue: PROJ-1107. Branch: `fix/proj-1107-record-check-rejects-descripti`. Pull request: https://github.com/876-workspace/876-projects/pull/523 (into `main`).

## Summary

The run-detail and model-mention checks now look at each description section on their own. They skip evidence sections (Actual behaviour, Environment, Evidence, Steps to reproduce, Logs, Output and similar) and quoted evidence (block quotes and code), and each finding names the section or field it applied to.

## Changed files

- `sdk/src/work-lints.ts` (`recordSections`, `evidenceHeading`, per-section checks and messages)
- `sdk/src/record-writing.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run src/record-writing.test.ts` | 50 passed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/work-structure/__tests__/work-structure.service.test.ts` | 78 passed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/issues/__tests__/issues.test.ts` | 126 passed, 2 failed (same on `main`) |
| `pnpm --filter @876/projects typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

None.

## Left undone

- Label lines without a Markdown heading are not treated as sections.

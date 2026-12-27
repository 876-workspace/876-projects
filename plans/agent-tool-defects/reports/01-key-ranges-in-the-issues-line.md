# Key ranges in the Issues line of a pull request report

## Summary

Complete. `classifyIssueKeys` now expands bounded same-prefix Issue key ranges on the `Issues:` declaration line, so finalize closes every Issue in a range such as `INV-834 to INV-877`.

## Changes

- `classifyIssueKeys` now expands a leading `KEY-a` / `KEY-b` range separated by `to`, `through`, `-` or `–` with whitespace around it. It expands both endpoints inclusive when the prefixes match, `b > a`, and the range has at most 200 keys; otherwise it keeps the existing first-key behavior. Trailing text stays ignored, and declaration order plus duplicate removal stay unchanged.
- Added regression coverage for all four separators, the Brief's `INV-737, INV-834 to INV-836` case, order and duplicate removal, trailing text, invalid descending and cross-prefix ranges, the 200-key boundary, and the 201-key fallback.

## Changed files

- `apps/api/src/modules/delivery/delivery.run-closeout.ts`: added Issue key range parsing and bounded expansion.
- `apps/api/src/modules/delivery/__tests__/delivery.run-closeout.test.ts`: added range regression tests.

## How it works now

`classifyIssueKeys` reads the first line outside code blocks and quotes that starts with `Issues:`. It splits the declared list at commas, trims each part, and reads the first full Issue key. When that part begins with two full keys of the same prefix separated by whitespace and `to`, `through`, `-`, or `–`, it expands the numeric range inclusive when the end is greater than the start and the range holds at most 200 keys. Text after a complete range is ignored. Any other part keeps only its first key, as before, and the loop stops at the first part without a key. The returned list keeps declaration order and removes duplicates. The entry point is `classifyIssueKeys` in `apps/api/src/modules/delivery/delivery.run-closeout.ts`.

## Verification

| Check | Result | Observation |
| --- | --- | --- |
| Before fix: `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.run-closeout.test.ts --maxWorkers=2` | Failed | Observed exit 1: 1 file, 7 failed, 7 passed. The new range-expansion cases failed before the implementation. |
| After fix: `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.run-closeout.test.ts --maxWorkers=2` | Passed | Observed exit 0: 1 file, 14 passed. |
| Brief command, before and after: `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.run-closeout --maxWorkers=2` | Failed | Observed exit 1: `No test files found`. The existing test file is under `src/modules/delivery/__tests__/`, so the Brief's filter does not match it. |
| Typecheck | Not run | Not run: the Brief names no typecheck. |
| Lint and Prettier | Not run | Not run: the Brief names neither; `.agents/rules/code-style.md` runs them in the commit workflow, and workers do not commit. |
| Full test suite and build | Not run | Not run: the worker rules forbid them. |

## Deviations

- The Brief's verification filter does not match the existing test path. Ran the exact test file with the same Vitest options to verify the change before and after.
- 876 `projects_context` timed out three times with `mcp/tool-timeout`. The Brief was read through `projects_read` and the plan folder; `projects_session` worked.

## Known limitations

None.

## Follow-up actions

None. The orchestrator runs the lane typecheck and re-runs the changed tests per the plan.

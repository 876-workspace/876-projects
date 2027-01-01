# Tool answers and repository checks: report

## Summary

All seven faults were present on HEAD and are repaired in the working tree. Nothing is committed.
The edits were already in the worktree when this worker started (file times 15:02 to 15:14). This worker reviewed them and ran the checks.

## Causes and changes

| Issue | Change |
| --- | --- |
| PROJ-1591 | `endedBoundSessionOrgs` (whole process) is gone; `endedBoundSessions` (each conversation) answers. |
| PROJ-1590 | `session end` no longer appends the fleet context. The session size test is a normal test. |
| PROJ-1594 | One whole call for each of the five operations; a test sends each through the record check and input schema. |
| PROJ-1596 | Both guide places name `No Goal: <reason>`. |
| PROJ-1595 | `--pull-request <event file>` checks title and text and names the line; the workflow also runs on `edited`. |
| PROJ-1593 | The two CLI test files start Git without the machine's settings. |
| PROJ-1603 | `containerFiles` sorts each directory before the limits apply. |

Other files touched: `mcp/src/gateway/session.ts`, `package.json` (`test:scripts`), `.github/AI_ATTRIBUTION_POLICY.md`, tests and a changeset.

## Checks

Each through `eight76 heavy --class check`.

| Check | Result |
| --- | --- |
| `node --test scripts/check-ai-attribution.test.mjs` | 12 passed |
| sdk: `vitest run --no-file-parallelism src/guidance` | 62 passed |
| cli: the two Git test files | 46 passed |
| mcp: `vitest run --no-file-parallelism` | 1,220 passed, 2 expected fail |
| mcp and sdk: `pnpm run typecheck` | passed |
| ESLint on the changed code files | no errors; warnings on lines outside the change |
| Git tests with a URL rewrite in the global settings | new: 46 passed; HEAD versions: 3 failed |
| New tests on HEAD sources (1591, 1603, 1594, 1595) | all fail (1595: all 12, as HEAD has no `--pull-request`) |

Prettier reports `describe.test.ts`, `session.test.ts` and `session.ts` in `mcp/src/gateway`. The HEAD versions are unformatted too; left as they are.

## For the orchestrator

- The two changed texts (`projects/templates`, `projects/work-management`) are auto-published shared rules. Stored copies change only after `pnpm guidance:seed` against the live database, then `eight76 guidance sync` in each repository.
- The two `it.fails` context tests now name PROJ-1358 and a date. The state of that Issue was not checked.

## Not run

The workflow itself on GitHub, the whole repository, and the seed.

## Known limitations

- The text check reads "generated/created ... by <tool>" and trailer lines. Other wordings pass.
- 876 MCP tools were not available: no `projects_context`, execution report or session end. The Brief was read from the plan folder.

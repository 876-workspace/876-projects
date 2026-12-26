# Short reads

Status: final. Brief `impbrf_01a2acda26ec702ab62ac64f82c8e19d`. Changes are uncommitted in `/root/wt/sub-check`.

## Summary

A summary read of one record now counts the lists inside it, shows the first five and names the call for the rest. Detail keeps 50 per list and says what was cut. Lists return short rows. Unknown names in `fields` are reported. `projects_describe` fits its limit. The Plan list takes a `folder` filter.

## Sizes (characters, text and data)

| Case | Before | After | Limit |
| --- | --- | --- | --- |
| Goal with 21 Issues | 797 / 6,539 | 354 / 513 | 6,000 |
| Run with 117 attempts | 109 / 1,763 | 143 / 223 | 6,000 |
| 10 Issues | 392 / 3,068 | 392 / 1,106 | 4,000 |
| `projects_describe` | 10,250 / 14,548 (10,255 / 14,554 at the start of this attempt) | 5,994 / 5,982 | 6,000 |

`describe` has 6 characters of text and 18 of data to spare. The next new resource will fail `check:sizes`.

## Deviations

- **Folder field name.** The API and SDK already returned the folder as `sourceFolder`, which the CLI uses. No second `folder` field was added. The MCP now keeps `sourceFolder` (or null) in `get` and `list`; the new filter is `folder`.
- **`id` in list rows.** It is dropped only for `issue`, `goal`, `project`, `software_entity`, `setting` and `lifecycle`. Briefs, Run steps and others are read by id only, so dropping it would leave their rows unreadable.
- **`more` uses ids.** `issue list` matches `goal` and `parent` by database id, so the example's Goal key would return nothing.
- **Describe text has no actions.** With them it cannot fit 6,000 characters. Actions are in the data, and `describe` with a resource lists them. A tool that shows only text needs that second call. A leading "A", "An" or "The" is also removed from each summary.
- **State objects in rows.** A row built from `state` keeps the name `state`.
- **Goal shape.** `goal.get` returns `goal.issues` in place of `memberIssues`, as in the Brief's example.
- **Files beyond the named scope.** `messages.ts`, `schemas.ts` (goal output schema), the SDK Plan query and resource, the API Plan list, and four test files.
- **Formatting.** Prettier also reformatted some older lines in changed gateway files.

## Also fixed

`selectFields` dropped a bare name such as `dueDate` when the same call asked for a dot path such as `issue.title`.

## Old tests changed

- `describe.test.ts`, `security.test.ts`, `feature-policy.test.ts`: new listing shape.
- `read.test.ts` "pages goal lists": compares keys, as Goal rows have no `id`.
- `sizes.test.ts`: removed `it.fails` from the Goal and describe cases.

## Verification

| Check | Result |
| --- | --- |
| `vitest run` in `mcp` (all files) | 130 files, 1,155 passed, 4 expected failures |
| `pnpm check:sizes` in `mcp` | 4 passed, 4 expected failures (phases 3 and 6) |
| `vitest run src/modules/plans --hookTimeout=90000 --testTimeout=60000` in `apps/api` | 106 passed, 13 skipped. With default timeouts, 6 hooks timed out |
| `vitest run src/plans` in `sdk` | 21 passed |
| `pnpm typecheck` in `mcp`, `sdk` | Passed |
| `pnpm typecheck` in `apps/api` | Passed after `pnpm generate`, with `NODE_OPTIONS=--max-old-space-size=6144` (default heap ran out) |
| ESLint on changed files | 0 errors, 5 existing warnings in `schemas.ts` |
| `git diff --check` | Passed |
| Live reads against a running API | Not run |

## Follow-up actions

- In `view: "detail"`, only the data is cut to 50. The handler's text still lists everything (a Goal lists up to 1,000 members).
- `docs.check` was refused (project outside the delegated scope). No docs pages were published; the Plan list's new `folder` query parameter needs its endpoint page.
- Guidance (phase 12) should say `sourceFolder`, unless the field is to be renamed together with the CLI.

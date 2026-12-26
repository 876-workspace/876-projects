# Integration of the local phases

## Summary

Complete and uncommitted. All conflicts are resolved in the files, and Phase 14 was reviewed and repaired. `sdk`, `cli`, `mcp` and `apps/api` typecheck. The full `mcp` and `apps/api` suites pass. The `cli` suite has failures that also happen on the integration branch without Phase 15, apart from 3 that pass when run alone. Git still lists the five files as unmerged until the orchestrator adds them.

## Conflicts

| File | Resolution |
| --- | --- |
| `cli/src/cli.ts` | Recipe launch runs the start check first, then builds the result with Phase 1's `delegateLaunchResult`, so an unconfirmed start stays in the warnings. |
| `cli/src/daemon/delegations.ts` | Both imports: `delegationReader` and `rightsLine`. |
| `cli/src/daemon/launch-recipe.ts` | `delegationReader`, `buildLaunchPreamble` and `rightsLine`. The old `buildWorkerPreamble` import is dropped. |
| `cli/src/daemon/run-command.ts` | Both import sets. `markAttachFailed` is gone in favour of `markLaunchFailed`. An independent launch passes no parent, so `markLaunchFailed` and `runDelegated` accept none. |
| `sdk/src/types/agent-sessions.test.ts` | Phase 15's refused-launch test is kept. Its copy of the `runtimeSummary` test is not: main had already removed that test. |

## Phase 14 review

Repaired:

1. **TLS and database options.** The new pool settings added `uselibpqcompat=true` for `sslmode=require`. In the installed `pg` parser that turns certificate checking off, for the API as well as the sync script. They also sent `search_path` as a startup option, which pooled Postgres endpoints commonly refuse (not tried against ours). The address now goes to `pg` unchanged, as before Phase 14, and Prisma still gets the schema. The check that names missing settings stays. A remote address that failed with P1011 before will still fail; use a `sslmode` that says what is wanted.
2. **Grok row.** Following the Brief, `harness-models.ts` and `seed.test.ts` are main's again. The report says `grok-4.7-build-fast` stays, but main had removed the row; the merge left only an unused parameter and a test for the absent row, which is deleted.
3. **Parent on a hidden project (with Phase 16).** `context.execution` in MCP failed as a whole when the parent could not be read. It now answers and says `Parent: <id> (could not be read)`. A test covers it.

Left as is:

- A repeated final report is compared with the newest final report of either kind. If a recovery report is newer, an unchanged normal report is filed again.
- The other claims match the code where read, and their tests pass.

## Built twice

A refused launch recipe was recorded twice in `commandRecipeInner`: by the older preflight handler and by Phase 15's `endRefused`. The preflight handler now turns `endRefused` off, so one record is written with its end class. No other duplicate of a refusal, end reason or start check was found between Phases 15, 17 and 19.

## Refused launch rights

The code names an Issue only when the launcher's live credential may read it. Tests already covered an unreadable project; two cases were added: a credential without `issue.read`, and a Team Issue the credential does not list. A hidden parent in another project is answered as not found (`review-11-core-access.test.ts`). No assertion was weakened. The expectations that changed are the three connection-setting tests replaced by one that requires the address unchanged, and the Grok cases above.

## Verification

Tests ran with the session's `PROJECTS_*` and `CLAUDE*` variables unset. The machine was heavily loaded (load average up to 30).

| Check | Result |
| --- | --- |
| `pnpm generate` | Passed |
| Typecheck `sdk`, `cli`, `mcp` | Passed |
| Typecheck `apps/api`, 8 GB | Passed |
| Changed tests of Phases 14 to 16: `apps/api` 14 files, `mcp` 5, `sdk` 2 | 473, 115 and 26 passed |
| `delivery.reports.integration.test.ts` on an own Postgres under `unshare -n` | 15 passed |
| Full `vitest run` in `mcp` | 1090 passed |
| Full `vitest run` in `apps/api` | 6901 passed, 635 skipped |
| Full `vitest run` in `cli` | 2780 passed, 46 failed, 1 skipped |
| Full `vitest run` in `cli` on an export of `HEAD` (no Phase 15) | 2629 passed, 44 failed |
| The 3 `cli` failures absent from that export, run alone twice | Passed both times |
| ESLint on the changed source files | 0 errors |
| Full `vitest run` in `sdk` | Not run |
| Other database integration tests, live launch | Not run |

Prettier flags `agent-sessions.test.ts` and `delivery.granted-worker-launch.test.ts`; both were already unformatted before this work, so they were not reformatted.

## Follow-up actions

- `git add` the five resolved files and commit the merge.
- Decide whether the recovery-report case above needs a fix.

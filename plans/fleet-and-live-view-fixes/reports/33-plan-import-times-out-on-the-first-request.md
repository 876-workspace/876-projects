# Plan import timeout

## Summary

Continued the recovered work for PROJ-1116. Plan imports now have a deadline sized to the files in each request, periodic waiting messages, and instructions for safely retrying a request with an uncertain result.

## Changes

- The SDK uses 60 seconds plus five seconds per import file, capped at five minutes. The ordinary request deadlines continue to apply to other operations.
- The CLI prints the current group every ten seconds while the request is pending and clears the progress timer when it settles.
- On a client timeout the CLI stops without replaying the group. It tells the operator to wait for the server to finish and reuse the same folder and Issue. When no Issue was supplied, it instructs the operator to check for an Issue created by the first attempt and pass its key on retry.

## Changed files

- `sdk/src/http.ts`
- `sdk/src/resources/delivery.ts`
- `sdk/src/http.test.ts`
- `cli/src/plans.ts`
- `cli/src/plans.test.ts`

## Verification

| Check | Result |
| --- | --- |
| `git show origin/plan/fleet-and-live-view-fixes:plans/fleet-and-live-view-fixes/briefs/33-plan-import-times-out-on-the-first-request.md` | Passed, Brief read |
| `pnpm --filter @876/projects exec vitest run src/http.test.ts` | Passed, 10 tests |
| `pnpm --filter @876/agent-runtime exec vitest run src/plans.test.ts` | Passed, 42 tests |
| `pnpm --filter @876/projects typecheck` | Passed |
| `pnpm --filter @876/agent-runtime typecheck` | Passed |
| `pnpm check:architecture` | Passed |
| `git diff --check` | Passed |
| `docs.check` workflow, dry run | Previewed; no records written |

All results above were observed. Tests cover a successful 50-second import, size-based deadlines of 65, 160 and 300 seconds, progress on a timed-out first group, retry guidance and timer cleanup.

## Known limitations

A retry after automatic Issue creation requires the operator to check whether the prior request created an Issue and reuse that Issue key. Server-side import jobs and automatic Issue-creation idempotency were outside the client deadline approach. Live API timing was not tested. No full test suite, deployment, commit, push or pull request was run.

The delegated credential did not permit reading the Project or Run context, though the Brief was returned. No native harness todo tool was available.


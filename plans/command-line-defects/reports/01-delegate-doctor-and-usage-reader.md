# Delegate options, doctor and usage reader report

## Summary

Fixed three command-line defects: `eight76 delegate` now waits when asked, `eight76 doctor` checks the MCP build in the checkout the running command comes from, and the Claude usage reader treats a valid report with no limits as a healthy empty reading instead of keeping an old figure.

## Defects

| Issue | Cause | Repair | Test |
| --- | --- | --- | --- |
| PROJ-1172 | `commandRecipeInner` parsed `--wait`, `--timeout` and `--install` for a live `delegate` but ignored `--wait` and `--timeout` on the Rex recipe path, returning at launch with exit 0. `--install` was already forwarded to `buildLaunchRecipe`. | In `cli/src/cli.ts`, when `--wait` is set after a successful Rex launch and status check, `commandRecipeInner` calls `commandWait` with the execution ID, timeout, inactivity timeout and `--json`, and returns its exit code. Without `--wait`, output is unchanged. `--install` and `--no-install` continue to pass to `buildLaunchRecipe`. All three options have working code, so none was removed. | `cli/src/daemon/delegate-recipe.test.ts` covers the wait exit code and arguments, default timeout and `--json`, no wait without `--wait`, and install forwarding. |
| PROJ-1236 | `runDoctor` called `inspectMcpBuildCurrency` without the running checkout. `resolveMcpDir` preferred `PROJECTS_MCP_SOURCE` and other environment or cache paths, so doctor inspected another checkout and reported `mcp build` stale after the running checkout was rebuilt. | `cli/src/api-version.ts` extracts `resolveMcpCandidate` and accepts `repoDir`; when set, only that checkout is inspected. `cli/src/integration/doctor.ts` passes `builds?.repoDir` from `inspectAgentToolsBuilds`, which locates the package the running CLI belongs to. | `cli/src/integration/integration.test.ts` builds a current running checkout and a stale alternate checkout named by `PROJECTS_MCP_SOURCE`, and expects `mcp build` `ok: true`. |
| PROJ-1241 | Claude `/usage` returns a valid report with no `Current session` or `Current week` lines when the subscription has ended. `readClaudeUsage` returned no rows, so `readHarnessUsage` treated it as `no rows parsed`, kept retrying and left the previous figure current. | `cli/src/daemon/usage-readers.ts` adds `isClaudeUsageReport`, matching the subscription header and the ended-subscription notice in JSON or plain text with ANSI stripped. `usage-collector.ts` returns a healthy empty read with `message: 'The provider reported no limits'` for a recognized Claude report; arbitrary output still fails. `usage-reader-state.ts` and `usage-snapshot.ts` persist, format and clear old windows; `usage-command.ts` and `usage-debug.ts` surface the message in merged/local views and diagnostics. | `cli/src/daemon/usage-collector.test.ts` covers a report without limit lines, the ended notice on stdout and stderr, and non-report output still failing. `cli/src/daemon/usage-snapshot.test.ts` covers clearing the old 81% figure, unknown quota, healthy collector, the message and `81%` absent from output. |

The ended-subscription wording was confirmed against strings in the installed `claude` binary without running it: `Claude Code can't use your Claude subscription...` and the header `You are currently using your subscription to power your Claude Code usage`.

## Changed files

- `cli/src/api-version.ts`
- `cli/src/cli.ts`
- `cli/src/daemon/delegate-recipe.test.ts`
- `cli/src/daemon/usage-collector.test.ts`
- `cli/src/daemon/usage-collector.ts`
- `cli/src/daemon/usage-command.ts`
- `cli/src/daemon/usage-debug.ts`
- `cli/src/daemon/usage-reader-state.ts`
- `cli/src/daemon/usage-readers.ts`
- `cli/src/daemon/usage-snapshot.test.ts`
- `cli/src/daemon/usage-snapshot.ts`
- `cli/src/integration/doctor.ts`
- `cli/src/integration/integration.test.ts`

## Verification

Ran in `/root/wt/ds-cli/cli`.

| Check | Result |
| --- | --- |
| `pnpm vitest run src/daemon/delegate-recipe.test.ts src/daemon/delegate-cli.test.ts src/daemon/startup-wait.test.ts src/daemon/delegate-admission.test.ts` | Passed: 4 files, 55 tests |
| `pnpm vitest run src/daemon/usage-collector.test.ts src/daemon/usage-readers.test.ts src/daemon/usage-snapshot.test.ts src/daemon/usage-debug.test.ts src/daemon/usage-preflight-command.test.ts src/daemon/usage-preflight.test.ts src/daemon/usage-agy-buckets.test.ts src/daemon/t3-usage-source.test.ts src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts` | Passed: 9 files, 143 passed, 1 skipped |
| `pnpm vitest run src/api-version.test.ts src/build-currency.test.ts src/integration/doctor.test.ts src/cli.test.ts` | Passed: 4 files, 48 tests |
| `pnpm vitest run src/integration/integration.test.ts -t "doctor"` | Passed: 3 passed, 89 skipped |
| `pnpm vitest run src/integration/integration.test.ts` | 90 passed, 2 failed: the two `automatic harness lifecycle` cases see the real `codex` ancestor PID (`3887033`) and receive extra `pid`, `pidStartTime` and `identityNativePid` fields. The same two failures reproduce from a clean `HEAD` archive in `/tmp`, so they predate this change. |
| `pnpm vitest run src/daemon/commands.test.ts` and the filtered rerun of its three failing cases | Full file alone: 47 passed, 3 failed. Filtered rerun: 2 passed, 1 failed (`does not trigger inactivity-timeout...` hits the 5000 ms test timeout). The same filtered result reproduces from a clean `HEAD` archive, so the failure predates this change; the other two failures were timing/load sensitive and did not reproduce. |
| `pnpm typecheck` | Passed |
| `pnpm exec eslint` on the 13 changed files | 0 errors, 7 pre-existing `@typescript-eslint/no-unused-vars` warnings on unchanged lines |

The new regression tests also fail against a clean `HEAD` archive in `/tmp`: the two `--wait` cases in `delegate-recipe.test.ts` return 0 instead of 3 and 2, the three no-limits cases in `usage-collector.test.ts` fail with `no rows parsed`, `usage-snapshot.test.ts` lacks the no-limits message, and the doctor test reports `mcp build` `ok: false`. They pass with the fixes above.

## Notes

- Prettier was run on the changed files. It wanted to reflow pre-existing sections of `api-version.ts`, `usage-command.ts` and `delegate-recipe.test.ts`, and unchanged neighbours such as `usage-ledger.ts` and `commands.ts` also fail `prettier --check`. The unrelated whole-file reflow was reverted to keep the change focused; new code follows the surrounding style.
- `--max-wait` and `--confirm-timeout` are not in the README or the Brief. The pre-existing unreachable direct-launch block in `commandDelegateInner` was left untouched per "Change nothing else".
- 876 MCP: `projects_context` succeeded at the start. Two `projects_read` calls for the Issues failed with `Transport closed`.
- No `claude` run or worker launch was performed; the tests use fakes.

## Follow-up actions

None for this Brief. The environment-sensitive failures in `integration.test.ts` and `commands.test.ts` are pre-existing and outside these defects.

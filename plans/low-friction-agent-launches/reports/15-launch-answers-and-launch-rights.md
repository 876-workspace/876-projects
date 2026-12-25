# Launch answers and launch rights

## Summary

Complete and uncommitted. All four requirements are built and tested. Typechecks pass for `sdk`, `cli` and `apps/api`. The test suites still have failures, and each one also happens at `HEAD` or passes when run alone.

An earlier worker wrote the production code. This session reviewed it, added the missing tests, updated the tests that described the old rules and ran the checks.

One thing changes for every user: `eight76 run` and `eight76 delegate` now wait at least 15 seconds after a worker starts before answering. `--no-confirm` skips the wait.

## Changes

### Refused and short-lived launches

- A launch refused after its execution is created ends that execution as failed, with the reason. It no longer counts as an unfinished child of its launcher.
- A worker that ends within 15 seconds without a report is a failed launch. The command answers `ok: false`, `state: refused`, with the tool's last message and no secrets.
- `run` and `delegate` share one start check and one `--confirm-timeout`.

### Clear answers

- A refused launch right names the missing rights, or the Issue the launcher's session does not cover and the option that fixes it. It names the Issue only when the launcher may read it.
- `--help` and `-h` print usage and exit with 0 on every command and subcommand.
- A free-text launch names its Brief after `--title`, else the task's first sentence, else the Issue. The Run keeps the Issue's title.

### Rights

- An orchestrator's rights cover its project. Before, a comment on another Issue was refused unless it sat under the launcher's Issue, and so was a launch from a session on another Issue.
- A worker still cannot launch an orchestrator or pass on a right it lacks.
- A `documenter` gets `documentation.manage` for its Issue's project when its launcher holds it.
- The launch output lists the rights beyond a plain worker's.

**Where the orchestrator role was lost:** no step drops it. `--role orchestrator` reaches the execution, the token, the API checks and the MCP principal unchanged. The refusals traced to the two Issue-subtree rules above. A launch without `--role orchestrator` still takes its role from the Brief's kind, and no kind maps to orchestrator. The original failing session was not reproduced.

## Changed files

| Path | Change |
| --- | --- |
| `apps/api/src/modules/delivery/delivery.delegation-service.ts` | Named refusals, project-wide orchestrator rights, documenter right, rights list |
| `apps/api/src/modules/delivery/delivery.worker-authorization.ts`, `software/project-access.ts` | Orchestrator covers its project; documenter's right counts as its own |
| `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`, `delivery.repository.ts` | Brief titles; execution role in token claims |
| `apps/api/src/modules/agent-sessions/agent-session.mapper.ts`, `agent-session.service.ts` | A report 876 wrote itself is not work |
| `sdk/src/agent-authority.ts`, `types.ts`, `types/agent-sessions.ts`, `resources/agent-sessions.ts` | Default rights per role, new fields, refused launches left out of unfinished children |
| `cli/src/daemon/launch-confirmation.ts`, `run-command.ts`, `engine.ts`, `exit-reasons.ts`, `recovery-report.ts`, `runtimes/rex-forwarder.ts` | Start check and short-life rule |
| `cli/src/daemon/delegations.ts`, `index.ts`, `launch-recipe.ts`, `launch/access.ts`, `launch/token.ts`, `redact.ts`, `cli/src/projects.ts` | Failed launches recorded, named refusals, rights line, token redaction |
| `cli/src/cli.ts`, `heavy.ts`, `help.ts` (new) | Help and start-check options |
| Tests beside these files, `cli/src/help.test.ts` (new) | New and updated tests |

### Contracts

- The delegation token response has an optional `extraCapabilities`.
- Token claims have an optional `executionRole`.
- A session report has an optional `synthetic`.
- `@876/projects/agent-authority` exports `defaultCapabilities`.
- `eight76 run` accepts `--no-confirm` and `--confirm-timeout`; `delegate` accepts `--no-confirm`.

### Changed test expectations

| Test | Why |
| --- | --- |
| Orchestrator writes in its subtree only | Now its project only |
| Task titled from its Issue | Now from the task |
| Documentation worker has no extra rights | A documenter now holds `documentation.manage` |
| Refused launches end as `crashed` | Now `startup-failed` |
| Daemon scenario tests with instant fake workers | Turn the short-life rule off (`failedLaunchMs: 0`); the rule has its own tests |

## Verification

Tests ran with this worker's `PROJECTS_*` and `CLAUDE*` variables unset, because they leak into the CLI tests. "`HEAD`" means the same tests on an export of the committed tree. The machine was heavily loaded by other work.

| Check | Result | Observation |
| --- | --- | --- |
| `vitest run` in `apps/api` | 7711 passed, 85 failed, 641 skipped | Same 85 fail at `HEAD` |
| `vitest run` in `cli` | 2730 passed, 44 failed, 1 skipped | 43 also fail at `HEAD`; the other, in `hook-requests.test.ts`, passed alone |
| `vitest run` in `sdk` | 3016 passed, 3 failed | Same 3 fail at `HEAD` |
| `pnpm typecheck` in `sdk`, `cli` | Pass | Observed |
| `pnpm typecheck` in `apps/api` | Pass at 8 GB | Ran out of memory at the 4 GB the Brief names |
| `prettier` | `help.ts`, `help.test.ts`, `cli.test.ts` formatted | The other files it flags were already unformatted at `HEAD` |
| `eslint` on changed files | 3 errors in `cli/src/daemon/index.ts` | All 3 are at `HEAD` |
| `docs.check` | 4 requirements open | Ran on 3 files; wider calls were refused or timed out |
| Live launch against a real API | Not run | |

Incident replay test 7 is timing-sensitive and failed intermittently both here and at `HEAD`.

## Deviations and known limitations

- **Merge main before the pull request.** The branch is behind `origin/main`, which changes `agent-session.service.ts`, `delegations.ts`, `launch-recipe.ts`, `run-command.ts` and `agent-sessions.test.ts`. This worker may not commit, so it did not merge.
- **`--attach`:** a session that ends at once is answered as refused, but the daemon only watches it, so it is recorded as an exit.
- **Start check:** a worker that dies just before the 15 seconds end, before the API hears of it, can still be answered as running.
- **Early `auth`, `usage-limit`, `oom` and model errors** keep their own end reason, because retries and waits depend on it.
- **MCP** still compares a documenter's rights with the plain worker set (`mcp/src/authorization.ts`), so it skips its own scope checks for that role. The API still enforces the project. Out of scope here.
- **A documenter launched with another `--grant`** reaches the launcher's other projects, as any granted worker does.
- **Not tested:** a refused child environment on `--attach`, and a real `docs.write` publish. The documenter tests check the permission the publish path reads.
- **Found, not fixed, already at `HEAD`:** `eight76 delegate` ignores `--wait`, `--max-wait` and `--install`. Only `--dry-run` reaches the code that reads them, so the rest of that function is unreachable. This may deserve an Issue.
- **Docs:** nothing published. Open: the permissions page for the delivery API, the CLI module page, and overview pages for `apps/api` and `cli`. They span several phases, so they are left to the orchestrator.

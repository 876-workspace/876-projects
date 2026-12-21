# Worker checks for changed code

## Summary

`eight76 check --changed` inspects the worktree diff against `HEAD` and untracked files, selects affected workspace packages and sibling tests, and runs Vitest's static import-aware related checks plus typechecks of touched packages. The worker preamble asks workers to use the command as their main check and report the exact results.

The interrupted worker's implementation was retained. Both acceptance criteria are implemented, and the scoped feature tests and CLI typecheck pass. The new check also found failures in existing related tests and reported them with a failing child exit status.

## Changed files

- `cli/src/check.ts` implements the changed-file command and propagates failures.
- `cli/src/check.test.ts` covers sibling selection, dependent workspace selection, typechecks, failed tests, deletions and invalid arguments.
- `cli/src/cli.ts` routes the command and lists it in help.
- `cli/src/daemon/launch/worker-prompt.ts` and `worker-prompt.test.ts` update and verify the shared preamble.
- This report records the resumed verification results.

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/check.test.ts src/daemon/launch/worker-prompt.test.ts src/cli.test.ts` | Passed, observed 25 tests across 3 files. |
| `pnpm --filter @876/agent-runtime typecheck` | Passed, observed exit 0. |
| `pnpm check:architecture` | Passed, observed. |
| `NODE_OPTIONS=--conditions=projects-source pnpm exec tsx cli/src/bin.ts check --help` | Passed, observed usage and exit 0. |
| `NODE_OPTIONS=--conditions=projects-source pnpm exec tsx cli/src/bin.ts check --changed` | Failed, observed exit 1. CLI related tests: 55 files passed, 14 failed, 1,055 tests passed, 85 failed, 1 skipped. CLI typecheck passed. MCP related tests: 75 files passed, 9 failed, 942 tests passed, 17 failed. The command continued after the CLI test failure and correctly returned failure. |
| `env -u PROJECTS_API_URL -u PROJECTS_BRIEF_ID -u PROJECTS_DAEMON_DIR -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID -u PROJECTS_ISSUE_ID -u PROJECTS_ORGANIZATION_ID -u PROJECTS_RUN_ID pnpm --filter @876/agent-runtime exec vitest run src/daemon/runtimes/t3.test.ts src/daemon/delegate-cli.test.ts src/run-finalize.test.ts` | Failed, observed 56 passed and 40 failed across 3 files. T3 and run-finalize passed after removing the inherited execution environment. Delegate CLI still failed with recipe/session validation errors. |
| `pnpm --filter @876/agent-runtime exec vitest list --related src/daemon/engine.ts` | Failed, observed unsupported `--related` option on `list`. The implemented command uses `vitest related --run`, which did run tests. |
| `git diff --check` | Passed, observed. |
| `docs.check` (dry run) | Observed preview of five changed code paths. No records written, as instructed by the Brief. |

## Known limitations

The check uses the default Vitest configuration and its static import graph. Suites requiring separate configurations or computed imports may require the Brief's additional checks. Markdown and plan artifacts are excluded. The command checks staged and unstaged worktree changes plus untracked files, as workers are instructed to leave changes uncommitted.

The broader importer test run found failures in existing CLI delegation, daemon and hook tests, plus MCP fleet, gateway, registry and other tests. No full package suite was invoked for this verification. The sampled delegate CLI errors come from recipe/session validation paths that existed at `HEAD`. A clean-environment rerun of all affected tests and a baseline comparison have not been performed. Resolving those other failures is outside the changed-check implementation and the new check surfaces them.

The 876 context returned the assignment and session but denied delegated project and run detail reads. No native todo tool was available in the harness. No commit, push or deployment was performed.

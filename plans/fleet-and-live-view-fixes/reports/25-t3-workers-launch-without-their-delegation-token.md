# Report: T3 workers launch without their delegation token (PROJ-1091)

PR: https://github.com/876-workspace/876-projects/pull/528 (into `feat/t3-launch-path`, branch `fix/proj-1091-t3-workers-launch-without-thei`)

## Summary

The T3 launch issued a delegation token and built the worker environment, then discarded it. The launch now checks whether T3's `t3_thread_launch` tool advertises an `env` parameter. If it does, the `PROJECTS_*` worker environment (with the token) goes to T3 on launch. If it does not, no token is issued and the launch warns that the worker runs under T3's own identity. A missing or expired T3 credential now stops the launch before a token is issued.

## Changed files

- `cli/src/daemon/runtimes/t3.ts`: `launchAcceptsEnv` on the T3 session from `tools/list`, `t3WorkerEnv`, reordered `startT3Delegation`.
- `cli/src/daemon/runtimes/t3.test.ts`: fake T3 answers `tools/list`; tests for env delivery, the no-env path and the not-connected path issuing nothing.

## Checks

- `pnpm --filter @876/agent-runtime exec vitest run src/daemon/runtimes src/daemon/delegations.test.ts`: 72 passed.
- `pnpm --filter @876/agent-runtime typecheck`: 0 errors.
- `pnpm check:architecture`: passed.

## Deviations

- The supported channel is the `env` argument of `t3_thread_launch`, detected from the tool's input schema. No T3 server source is in this repository, so this is the most reasonable default.

## Left undone

- Confirming that a released T3 Code server accepts `env`. Until it does, the worker reports under T3's identity, not its own Execution (the second acceptance criterion depends on T3).
- `feat/t3-launch-path` is already in `main`; this fix needs its own route to `main`.

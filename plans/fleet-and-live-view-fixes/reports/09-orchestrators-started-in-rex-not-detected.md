# Orchestrators started in Rex not detected: report

Issue: PROJ-1088. Branch: `fix/proj-1088-orchestrators-started-in-rex-n`. Pull request: https://github.com/876-workspace/876-projects/pull/512 (into `main`).

## Summary

The hook and daemon already carried `REX_BLOCK` to the Rex forwarder; the forwarder then refused the block because it was not created by Rex's terminal creator, and refused refs without the `block:` prefix. Registered blocks are now adopted regardless of creator, and block refs are normalized.

## Changed files

- `cli/src/runtimes/rex-forwarder.ts` (`rexBlockRef`, `register`, `adopt`, reconcile registrations)
- `cli/src/runtimes/rex-forwarder.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/runtimes/ src/daemon/engine.test.ts` | 130 passed |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- The orchestrator role comes from the PROJ-1080 change (hook-started conversations record `orchestrator`); not duplicated here.

## Left undone

- Live reproduction in Rex: the Brief notes none was available, and none could be run from the cloud session.

## Summary

Verification is partial. The relaunch implementation conflicts with the Brief's source-record requirement and does not establish per-execution actor authority. Type checking could not be completed within available memory. No source fixes were made.

## Changed files

This report only. Prisma client was generated locally as an ignored build artifact.

## How it works now

The service takes the Brief, Run, parent and role from the ended execution, the claim from its issue claim, and the machine and setup from a delegate start. The public web route requires `issues.edit` and supplies the authenticated user ID. The service rejects delegated callers, but does not check whether that user may relaunch this particular execution; `createDelegation` receives a null caller principal. The internal endpoint requires an internal key and accepts the actor ID in its body.

`findRelaunchSource` follows `sourceRef` to earlier attempts when the execution has no start record. This contradicts the Brief's requirement to use its own `delegate_start` record. Stopped the affected review/fix step rather than choosing between the Brief and this retry-chain behavior. Remaining changes in the diff have not received a complete correctness review.

## Verification

All test commands used `NODE_OPTIONS=--max-old-space-size=2048`. Results below are observed.

| Check | Result |
| --- | --- |
| `git status --short --branch`, `git log -5 --oneline`, `git diff --stat origin/main`, `git diff --name-only origin/main` | Exit 0; branch `intake/live-view-stack`, untracked plan folder; merge commit c47e2789b. |
| `pnpm exec vitest run --config vitest.config.ts src/features/agents/agents-page.test.tsx src/features/agents/presence/{adapter.test.ts,attempt-groups.test.ts,execution-list.test.tsx,plan-map.test.tsx,retry-launch.test.tsx,row-status.test.ts}` | Exit 0; 7 files, 188 tests passed. No changed tests in `src/features/projects/plans`. |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/delivery/__tests__/delivery.relaunch-service.test.ts src/modules/delivery/__tests__/delivery.commands-service.test.ts` | Exit 0; 8 tests passed in relaunch file; commands-service file does not exist and was not run. |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/delivery/__tests__/delivery.commands.test.ts src/modules/delivery/__tests__/delivery.commands-repository.test.ts` | First exit 1: missing generated Prisma client. After generation, exit 0; 2 files, 15 tests passed. |
| `pnpm --filter @876/projects-api generate` | Exit 0. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/end-face.test.ts` | Exit 0; 16 tests passed. |
| `pnpm --filter @876/projects exec vitest run src/daemon-commands.test.ts src/machines.test.ts src/resources/delivery-sessions.test.ts` | Exit 1; 49 passed, 3 failed in unchanged `machines.test.ts`: expected quota labels omit provider, actual labels include it. No baseline comparison was run. |
| `pnpm exec tsc --noEmit --incremental false` | Exit 1: default 1 GB heap exhausted. Retry with `NODE_OPTIONS=--max-old-space-size=2048` stopped with exit 130 under memory pressure at approximately 1.9 GB RSS. |
| `NODE_OPTIONS=--max-old-space-size=2048 pnpm --filter @876/agent-runtime exec tsc --noEmit` | Stopped with exit 130 under memory pressure at approximately 1.9 GB RSS. |
| `NODE_OPTIONS=--max-old-space-size=2048 pnpm --filter @876/projects exec tsc --noEmit` | Stopped with exit 130 under memory pressure at approximately 1.9 GB RSS. |
| `NODE_OPTIONS=--max-old-space-size=1024 pnpm --filter @876/projects-api exec tsc --noEmit` | Exit 1: heap exhausted. Error count and `origin/main` comparison not available. |

## Follow-up actions

Resolve the source-record contradiction and define/enforce the actor authorization, with regression tests. Complete the diff review and run the four type checks, including the API baseline comparison, on a machine with sufficient memory. Investigate the SDK quota-label failures against main. No docs check was run because no source was changed.

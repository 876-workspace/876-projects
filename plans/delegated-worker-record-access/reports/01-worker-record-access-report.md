# Delegated worker access to project records

## Summary

Implemented the record-access changes from the Brief and GitHub issue #220. Delegated workers can list, search and get Issues, Goals, Plans and Decisions in their credential’s project. Launchers can add capabilities they hold, including the ability to rename Issues and Goals.

## Changes

- The API applies project access to record reads independently of Issue assignment. Tenant-bound bearer verification and the resource guards still enforce organization and project boundaries.
- The shared delegation schema accepts the orchestrator role. The CLI forwards `--grant` through headless and attached launches. An active delegated launcher’s credential limits its child’s capabilities, and token issuance validates requested capabilities against the launcher’s live authority.
- The API accepts access requests for canonical capabilities outside the default worker set. The direct parent’s grant is checked before approval. Approval extends credentials issued with role defaults as well as credentials issued with explicit capabilities.
- Goal and project Decision list queries accept `q` alongside their existing filters. The SDK serializes the search text, and MCP exposes the record reads and permits Issue and Goal updates when the worker holds the appropriate capability.

## Changed files

| Area | Paths |
| --- | --- |
| Bearer authorization and delegation | `apps/api/src/modules/delivery/delivery.worker-authorization.ts`, `delivery.delegation-service.ts`, `delivery.managed-delegation-service.ts`, `delivery.access-service.ts`, `delivery.repository.ts`, `delivery.schemas.ts`, and `apps/api/src/http/errors.ts` |
| Record search | `apps/api/src/modules/delivery/delivery.decision-inbox.ts`, `apps/api/src/modules/work-structure/work-structure.{controller,repository,schemas,service}.ts`, `sdk/src/resources/{delivery,goals}.ts`, and `sdk/src/types.ts` |
| Launch contracts and CLI | `sdk/src/{agent-authority,delegations}.ts`, `sdk/src/agent-daemon/protocol.ts`, `cli/src/{cli,projects}.ts`, and `cli/src/daemon/{delegations,index,run-command}.ts` |
| MCP authorization and record handlers | `mcp/src/{authorization,handlers,schemas,tool-authorization,tool-policy}.ts` |
| Regression tests | Scoped API, CLI, SDK and MCP suites listed below |

## Verification

| Check | Result | Evidence |
| --- | --- | --- |
| API unit tests | 239 passed across 8 files | Observed |
| API worker bearer integration | 22 passed | Observed on a freshly migrated loopback database |
| SDK | 40 passed across 4 files | Observed |
| CLI | 109 passed across 4 files | Observed with the active session’s daemon and credential environment removed from the subprocess |
| MCP | 116 passed across 5 files | Observed |
| `git diff --check` | Passed | Observed |
| Full repository suites and SDK typecheck | Outside the Brief’s verification scope | Not run |

```bash
eight76 heavy --class test -- pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.delegation.test.ts src/modules/delivery/__tests__/delivery.access-service.test.ts src/modules/delivery/__tests__/delivery.decision-inbox.test.ts src/modules/delivery/__tests__/delivery.worker-project-key.test.ts src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts src/modules/delivery/__tests__/delivery.managed-delegation-service.test.ts src/modules/work-structure/__tests__/work-structure.service.test.ts src/modules/work-structure/__tests__/work-structure.schemas.test.ts
eight76 heavy --class test -- pnpm --filter @876/projects-api exec vitest run --config vitest.delegated-record-220.tmp.config.ts --maxWorkers=1 src/modules/delivery/__tests__/delivery.worker-auth.integration.test.ts
eight76 heavy --class test -- pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/agent-authority.test.ts src/delegations.test.ts src/resources/goals.test.ts src/resources/delivery-decisions.test.ts
eight76 heavy --class test -- env -u PROJECTS_DAEMON_DIR -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID -u PROJECTS_BRIEF_ID -u PROJECTS_RUN_ID -u PROJECTS_API_URL -u PROJECTS_ORGANIZATION_ID pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/daemon/run-command.test.ts src/daemon/delegate-cli.test.ts src/daemon/delegations.test.ts src/projects.test.ts
eight76 heavy --class test -- pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/gateway/security.test.ts src/planning-tools.test.ts src/decisions-tools.test.ts src/delegation-access-tools.test.ts src/tool-policy.test.ts
```

## Deviations

The first API command needed `--class test` for heavy admission. Parallel Vitest forks failed on the host, so the final commands used one worker. The standard integration configuration pointed at a database missing the Decision numbering migration. A temporary configuration used a fresh loopback database with the checked-in migrations and was removed after verification.

## Known limitations

Explicit grants and the orchestrator role require an online launch on a runtime that accepts the worker credential. The external T3 launch path does not forward that credential. Issue reparenting and moving Issues between projects stay outside delegated updates.

The assignment returned the expected Brief and Run membership, and the launcher environment matched the execution and Run IDs. 876 denied the separate project, Run and Session lookups, so the registered model could not be independently verified. `docs.check` ran with the canonical project ID and found 16 open items. `projects_describe` reported that this credential’s workflow surface does not expose `docs.write`.

## Follow-up actions

Publish the contract, permissions and module documentation in the orchestrated documentation phase. The temporary database, Vitest configuration and verification logs were removed.

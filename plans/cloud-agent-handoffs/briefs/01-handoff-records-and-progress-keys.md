# Handoff records and progress keys

Issue: PROJ-1181 · Report: `plans/cloud-agent-handoffs/reports/01-handoff-records-and-progress-keys.md`

## Objective

An orchestrator can create, read, re-key and close a handoff through the Projects API and SDK. Follow D02 and D03.

## Scope

- `apps/api/prisma/schema/delivery.prisma` and one migration
- A new module `apps/api/src/modules/work-handoffs/`
- `apps/api/src/platform/ids.ts`, `apps/api/src/http/errors.ts`, `apps/api/src/http/routes.ts`
- `sdk/src/work-handoffs.ts`, a resource in `sdk/src/resources/`, and the contracts export

Read `.agents/rules/database-schema.md`, `.agents/rules/api/index.md` and `.agents/rules/sdk-conventions.md` first.

## Requirements

### 1. Tables

Follow the conventions of `DelegationToken` in the same schema file: string ids from `generateId`, `BigInt` Unix seconds, composite tenant keys.

`WorkHandoff`, table `projects_work_handoffs`, id prefix `who_`:

| Field | Type | Notes |
| --- | --- | --- |
| `tenantId`, `projectId` | String | |
| `planId` | String? | the plan its Briefs share, if any |
| `title` | String | defaults to the plan's title, else the first Brief's |
| `harnessKey` | String | |
| `model` | String | as the caller gave it |
| `status` | String | `open`, `closed`; `CHECK` in the migration |
| `closeReason` | String? | `finished`, `closed`, `expired`; `CHECK` |
| `keyHash` | String? | unique across all tenants, because the agent sends no organization |
| `keyLastFour` | String? | |
| `keyExpiresAt`, `keyRevokedAt` | BigInt? | |
| `createdByUserId`, `createdByExecutionId` | String? | |
| `lastContactAt` | BigInt? | last accepted agent request |
| `rateWindowAt`, `rateCount` | BigInt?, Int | used in phase 2 |
| `closedAt`, `createdAt`, `updatedAt` | BigInt | `closedAt` optional |

`WorkHandoffItem`, table `projects_work_handoff_items`, id prefix `whi_`:

| Field | Type | Notes |
| --- | --- | --- |
| `tenantId`, `handoffId`, `briefId` | String | |
| `issueId` | String? | see step 3 |
| `position` | Int | from 1; unique in the handoff |
| `status` | String | `waiting`, `working`, `blocked`, `finished`, `released`; `CHECK` |
| `executionId` | String? | set when started |
| `message` | String? | latest progress or blocked text |
| `messageAt`, `startedAt`, `finishedAt` | BigInt? | |
| `pullRequestUrl` | String? | |
| `createdAt`, `updatedAt` | BigInt | |

Add a partial unique index in the migration SQL on `(tenant_id, brief_id)` where `status IN ('waiting','working','blocked')`. This is what allows one open handoff per Brief under concurrent requests. Cascade items from the handoff, and add the indexes the queries below need. Run `pnpm check:database` and do not add baseline entries.

### 2. Key

Follow `issueDelegationToken` in `delivery.delegation-service.ts`:

```ts
export const HANDOFF_KEY_PREFIX = 'pjho_'
const key = HANDOFF_KEY_PREFIX + randomBytes(32).toString('base64url')
```

Store the SHA-256 hash and last four characters. The full key is in the create and re-key answers only. Never log it, put it in an event or return it from a read.

`expiresInDays`: integer 1 to 30, default 7.

### 3. Create

```ts
export const createWorkHandoffSchema = z.strictObject({
  briefIds: z.array(z.string().trim().min(1).max(200)).min(1).max(30),
  harness: externalWorkerHarnessSchema,
  model: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200).optional(),
  withKey: z.boolean().default(true),
  expiresInDays: z.number().int().min(1).max(30).default(7),
  createdByExecutionId: z.string().trim().min(1).max(200).optional(),
})
```

Reuse `externalWorkerHarnessSchema` from `sdk/src/external-execution.ts`.

In one transaction:

1. Load every Brief. All must exist in the tenant and belong to one project, through the Run or the phase, as `projectIdForBrief` resolves it.
2. Refuse a Brief that is closed for attempts (`isBriefClosedForAttempts`), or in another open handoff.
3. Work out the Issue of each Brief: the single Issue of its plan phase (`PlanPhaseIssue`), else its Run's Issue. When a phase has several Issues, use the first by position in the phase and say so in the report.
4. Create the handoff and its items in the order given.
5. Record a delivery event `work-handoff.created` with the harness, model and number of Briefs, following `recordDeliveryEvent`.

| Error | Status | When |
| --- | --- | --- |
| `projects/brief-not-found` | 404 | a Brief is missing or in another tenant |
| `projects/brief-closed` | 409 | existing error |
| `projects/work-handoff-mixed-projects` | 422 | Briefs from two projects |
| `projects/work-handoff-brief-taken` | 409 | names the Brief and the agent that holds it |
| `projects/work-handoff-not-found` | 404 | |
| `projects/work-handoff-closed` | 409 | re-key or close of a closed one |

A race that hits the partial unique index returns `work-handoff-brief-taken`, not a 500.

### 4. Other operations

| Method and path, under `/v1/organizations/:organizationId/delivery` | Does |
| --- | --- |
| `POST /work-handoffs` | create |
| `GET /work-handoffs?state=open\|closed\|all&projectId=&limit=` | list, newest first |
| `GET /work-handoffs/:handoffId` | one, with items |
| `POST /work-handoffs/:handoffId/key` | replace the key; the old one stops at once |
| `POST /work-handoffs/:handoffId/key/revoke` | revoke the key and keep the handoff open |
| `POST /work-handoffs/:handoffId/close` | close with reason `closed` |

Close: set unfinished items to `released`, revoke the key, end their open Executions as cancelled with the reason "The handoff was closed", and release their Issue claims with `releaseForExecutions`. Leave the Issue's status alone. Do this in one transaction.

Guards: `requireInternalKey`, `requireModules('delivery')`, and a project guard built with `requireProjectAccessVia`, as `agent-session.routes.ts` does. Create checks write access to the project of every Brief. List returns only projects the viewer can read (`attachOrganizationProjectScope`). A delegated worker (`pjdt_`) cannot create, re-key or close a handoff.

### 5. Shape returned

```ts
type WorkHandoff = {
  object: 'projects.work-handoff'
  id: string
  projectId: string
  projectKey: string
  planId: string | null
  title: string
  harness: ExternalWorkerHarness
  harnessName: string
  model: string
  status: 'open' | 'closed'
  closeReason: 'finished' | 'closed' | 'expired' | null
  key: { lastFour: string; expiresAt: number; state: 'active' | 'expired' | 'revoked' } | null
  createdByUserId: string | null
  createdByExecutionId: string | null
  lastContactAt: number | null
  createdAt: number
  closedAt: number | null
  items: {
    position: number
    briefId: string
    briefKey: string
    title: string
    issueKey: string | null
    status: 'waiting' | 'working' | 'blocked' | 'finished' | 'released'
    executionId: string | null
    message: string | null
    messageAt: number | null
    startedAt: number | null
    finishedAt: number | null
    pullRequestUrl: string | null
  }[]
}
```

Create and re-key return `{ handoff: WorkHandoff, key: string | null }`.

### 6. SDK

`projects.delivery.workHandoffs`: `create`, `list`, `retrieve`, `replaceKey`, `revokeKey`, `close`. Follow `createFleetResource` in `sdk/src/resources/machines.ts`. Add the routes to any OpenAPI file or route inventory test that lists delivery routes.

## Constraints

- No version fields. No change to `DelegationToken`.
- Handlers stay thin; queries live in a repository file.

## Out of scope

The routes the agent calls, commands and screens.

## Verification

- Create: order kept, title default, Issue resolution, each error in the table.
- Two concurrent creates for one Brief: exactly one succeeds. Use the delivery database test setup (`vitest.delivery-db.config.ts`).
- Create without a key: `key` is null in both places.
- A read never contains the key or its hash; assert on the serialized JSON.
- Replace: the old hash is gone. Revoke: state is `revoked` and the handoff stays open.
- Close: items released, Executions ended, claims released, Issue status unchanged.
- Access: another tenant, a member without access, a delegated worker.

```bash
pnpm check:database
pnpm --filter @876/projects exec vitest run src/work-handoffs.test.ts src/resources
pnpm --filter @876/projects typecheck
pnpm --filter @876/projects-api exec vitest run src/modules/work-handoffs
pnpm --filter @876/projects-api typecheck
```

If the database tests cannot run in your environment, write them, say so in the report, and do not claim they passed.

## Deliverables

- The migration, module, SDK resource and tests
- The report, with the exact results of each command

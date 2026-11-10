# Phase 4b: Decision service (numbers, ADR fields, revisions, transitions, supersede)

Size: M. Worker: Gemini (agy2). Parent: `briefs/04-decisions.md`, section "Service rules (04b)". Depends on 04a (accepted).

## Goal

Creating a Decision gives it a project, a plan-scoped number, the ADR fields and revision 1. Editing its text writes a new revision. Status changes follow the allowed transitions, and superseding checks the target. Every Decision response carries `displayId` and `planKey`. Proven by the API tests below.

## Context

- Prisma `Decision` (after 04a): new columns `projectId, number, contextMarkdown, alternatives, consequencesMarkdown, verificationMarkdown, decidedAt, decidedByUserId, decidedByExecutionId, provenance, sourceRef, currentRevision`, plus models `DecisionRevision` and `DecisionReference`. Partial unique indexes: `(plan_id, number)` where `plan_id` is not null, `(project_id, number)` where `plan_id` is null.
- `apps/api/src/modules/delivery/delivery.repository.ts`:
  - `listDecisionsByRun` (~1000), `listDecisionsByScope` (~1011), `retrieveDecision` (~1022), `createDecision(params)` (~1032), `updateDecision(id, params)` (~1052);
  - all return `DecisionRow`.
- `apps/api/src/modules/delivery/delivery.serializers.ts`: `DecisionRow` type (~205) and `serializeDecision(row)` (~700).
- `apps/api/src/modules/delivery/delivery.plan-service.ts`: `createDecision(organizationId, runId, body, options)` (~797; `run.data.projectId` known; calls `repository.createDecision`) and `updateDecision(organizationId, decisionId, body, options)` (~901). The existing supersede check message is "same run". Read lines 797–1000 fully.
- `apps/api/src/modules/delivery/delivery.phase-service.ts`: `createScopedDecision(organizationId, scope, body, options)` (~101; `owner.projectId` known).
- `apps/api/src/modules/delivery/delivery.decision-inbox.ts`: project inbox queries. Check whether it reads `projects_decisions` with its own Prisma query; if so, add the same `plan` include (step 2).
- `apps/api/src/modules/delivery/delivery.schemas.ts`: `createDecisionBodySchema` (~759), `createScopedDecisionBodySchema` (~774), `updateDecisionBodySchema` (~815).
- `apps/api/src/modules/delivery/delivery.controller.ts`: `createDecision`, `createPlanDecision`, `createPhaseDecision`, `updateDecision` (~731–860).
- `apps/api/src/http/session-auth.ts`: `getSessionUserId(res)`. Acting user = `getSessionUserId(res) ?? req.header('x-actor-user-id')?.trim() ?? null`.
- SDK `decisionSchema` (`sdk/src/types.ts` ~4714), `CreateDecisionInput`, `UpdateDecisionInput`.
- Errors to add (exact messages in `plans/preferences-and-planning-records/guidance/errors.md`, rows 04): `projects/decision-number-unknown` (404), `projects/decision-plan-required` (422), `projects/decision-transition-invalid` (409), `projects/decision-reference-invalid` (422), `projects/decision-supersede-invalid` (422).

## Decisions that apply

- D06: "A changed choice supersedes. A changed description is a revision." "Display is `D08` inside its Plan and `<PLAN-KEY>/D08` elsewhere." "Imported 'accepted' is a source assertion, not human approval."

## Scope

You may change only:

- `delivery.repository.ts` (decision functions only)
- `delivery.serializers.ts` (`DecisionRow`, `serializeDecision`)
- `delivery.plan-service.ts` (`createDecision`, `updateDecision`, and one new export)
- `delivery.phase-service.ts` (`createScopedDecision`)
- `delivery.decision-inbox.ts` (plan include only)
- `delivery.schemas.ts` (decision body schemas)
- `delivery.controller.ts` (decision handlers and the new by-number handler)
- `delivery.routes.ts` (one route)
- `apps/api/src/http/errors.ts` (five codes)
- `sdk/src/types.ts` (`decisionSchema`, `CreateDecisionInput`, `UpdateDecisionInput` only)
- the decision tests in `apps/api/src/modules/delivery/`

## Steps

1. **Errors.** Add the five codes with exact messages.

2. **Row and serializer.**
   - `DecisionRow` gains every new column with its Prisma type (`number: number | null`, `alternatives: unknown`, `decidedAt: bigint | null`, …) plus `plan?: { key: string } | null`.
   - `serializeDecision` adds:

```ts
    projectId: row.projectId ?? null,
    number: row.number ?? null,
    displayId: row.number === null || row.number === undefined ? null : `D${String(row.number).padStart(2, '0')}`,
    planKey: row.plan?.key ?? null,
    contextMarkdown: row.contextMarkdown ?? '',
    alternatives: decisionAlternativesSchema.catch([]).parse(row.alternatives),
    consequencesMarkdown: row.consequencesMarkdown ?? '',
    verificationMarkdown: row.verificationMarkdown ?? '',
    decidedAt: row.decidedAt === null || row.decidedAt === undefined ? null : fromDbUnixSeconds(row.decidedAt),
    decidedByUserId: row.decidedByUserId ?? null,
    decidedByExecutionId: row.decidedByExecutionId ?? null,
    provenance: row.provenance ?? 'native',
    sourceRef: row.sourceRef ?? null,
    currentRevision: row.currentRevision ?? 1,
```

   - `decisionAlternativesSchema` is defined in the SDK (step 3) and imported.
   - Every repository read and write that returns a `DecisionRow` adds `include: { plan: { select: { key: true } } }`. That covers `listDecisionsByRun`, `listDecisionsByScope`, `retrieveDecision`, `createDecision` and `updateDecision`, plus the inbox queries if they serialize Decisions.

3. **SDK types** (`sdk/src/types.ts`, next to `decisionSchema`):

```ts
export const decisionAlternativesSchema = z
  .array(z.object({ option: z.string().trim().min(1).max(500), reason: z.string().trim().min(1).max(5000) }))
  .max(20)
```

   - `decisionSchema` gains: `projectId: z.string().nullable(), number: z.number().int().nullable(), displayId: z.string().nullable(), planKey: z.string().nullable(), contextMarkdown: z.string(), alternatives: decisionAlternativesSchema, consequencesMarkdown: z.string(), verificationMarkdown: z.string(), decidedAt: z.number().nullable(), decidedByUserId: z.string().nullable(), decidedByExecutionId: z.string().nullable(), provenance: z.enum(['native', 'imported']), sourceRef: z.string().nullable(), currentRevision: z.number().int()`.
   - `CreateDecisionInput` gains `contextMarkdown?`, `alternatives?`, `consequencesMarkdown?`, `verificationMarkdown?`, `provenance?: 'native' | 'imported'`, `sourceRef?`.
   - `UpdateDecisionInput` gains the four text fields (`contextMarkdown?`, `alternatives?`, `consequencesMarkdown?`, `verificationMarkdown?`) and `revisionNote?: string`.

4. **Body schemas** (`delivery.schemas.ts`):
   - `createDecisionBodySchema` adds:
     - `contextMarkdown: z.string().max(50000).optional()`
     - `alternatives: decisionAlternativesSchema.optional()`
     - `consequencesMarkdown: z.string().max(50000).optional()`
     - `verificationMarkdown: z.string().max(50000).optional()`
     - `provenance: z.enum(['native', 'imported']).optional()`
     - `sourceRef: z.string().trim().min(1).max(500).optional()`

     `createScopedDecisionBodySchema` inherits them.
   - `updateDecisionBodySchema` adds the four text fields (same types, `.nullable()` not allowed) and `revisionNote: z.string().trim().max(500).optional()`.

5. **Repository.**
   - `createDecision(params)` becomes transactional and returns the row with its plan included. `params` adds `projectId: string`, the ADR fields, `provenance`, `sourceRef`, `decidedAt`, `decidedByUserId`, `decidedByExecutionId`, and `revisionAuthor: { userId: string | null; executionId: string | null }`. Inside `prisma.$transaction`:
     1. `number = (max(number) where planId = params.planId if planId else projectId = params.projectId and planId null) + 1` (`aggregate _max`).
     2. Create the Decision with `number` and `currentRevision: 1`.
     3. Create `DecisionRevision` revision 1, copying the text fields, with id `generateId('decisionRevision')`.

     Wrap the transaction in a retry loop (up to 3 attempts) when Prisma throws `P2002` on the number index. After 3 failures, rethrow.
   - `updateDecision(id, params)` adds the four text fields, `decidedAt`, `decidedByUserId`, `decidedByExecutionId`, and an optional `revision?: { note: string | null; userId: string | null; executionId: string | null }`. When `revision` is given, in one transaction: update the Decision with `currentRevision: { increment: 1 }`, then insert a `DecisionRevision` with `revision = <new currentRevision>` and the Decision's **new** text fields (read them back from the updated row).
   - New: `retrieveDecisionByNumber(tenantId, planId, number)`.

6. **Create rules**, in both `createDecision` (plan-service) and `createScopedDecision` (phase-service):
   - If `body.status === 'superseded'`, return `projects/decision-transition-invalid` with `{ from: 'new', to: 'superseded' }`.
   - Pass `projectId` (`run.data.projectId` or `owner.projectId`), the ADR fields, `provenance: body.provenance ?? 'native'` and `sourceRef: body.sourceRef ?? null`.
   - When the status is `accepted` or `rejected` **and** provenance is not `imported`, set `decidedAt` to now and `decidedByExecutionId` to `body.executionId ?? null`. `decidedByUserId` comes from `options.actorUserId` (new option, step 8).
   - `revisionAuthor` = `{ userId: options.actorUserId ?? null, executionId: body.executionId ?? null }`.
7. **Update rules** in `updateDecision` (plan-service). Replace the existing supersede validation (the "same run" rule) with:
   - **Transition** (when `body.status` is given and differs from `existing.status`): allowed pairs are `proposed→accepted`, `proposed→rejected`, `accepted→superseded`. Otherwise return `projects/decision-transition-invalid` with `{ from: existing.status, to: body.status }`.
   - **Supersede** (when the final status is `superseded`):
     - `supersededById` is required; keep the existing error for a missing one;
     - the target exists in the tenant, `target.projectId === existing.projectId`, `target.id !== existing.id`, and `target.status` is `proposed` or `accepted`;
     - otherwise return `projects/decision-supersede-invalid`.
   - **Decided fields**: on a transition to `accepted` or `rejected`, set `decidedAt = now`, `decidedByExecutionId = body.executionId ?? null`, `decidedByUserId = options.actorUserId ?? null`.
   - **Revision**: if any of `title`, `decisionMarkdown`, `rationaleMarkdown`, `contextMarkdown`, `alternatives`, `consequencesMarkdown`, `verificationMarkdown` is present **and** differs from the existing value, pass `revision: { note: body.revisionNote ?? null, userId: options.actorUserId ?? null, executionId: body.executionId ?? null }`. Compare `alternatives` with `JSON.stringify`.
   - Keep every other existing check (run mutability, attribution, step, approval) unchanged and in its current order.
8. **Acting user.** The `options` objects of `createDecision`, `createScopedDecision` and `updateDecision` gain `actorUserId?: string | null`. In the controller, the four decision handlers (`createDecision`, `createPlanDecision`, `createPhaseDecision`, `updateDecision`) pass `actorUserId: getSessionUserId(res) ?? req.header('x-actor-user-id')?.trim() ?? null`.
9. **By number.**
   - Add the export `retrieveDecisionByNumber(organizationId, planId, numberText)` in `delivery.plan-service.ts`:
     1. Parse `numberText` with `/^D?0*(\d+)$/i`.
     2. Fail with `projects/decision-number-unknown` and `{ plan: planId, number: numberText }` when it does not parse or no row exists.
     3. Otherwise return the serialized Decision.
   - Route: `router.get('/delivery/plans/:planId/decisions/by-number/:number', [requireInternalKey, requireModules('delivery')], controller.retrieveDecisionByNumber)`, placed **before** any `/delivery/plans/:planId/decisions/:x` route if one exists.

## Tests to write

API service tests (follow the existing decision test file's mocking style; find it with `ls apps/api/src/modules/delivery/*decision*.test.ts`):

1. Two plan-scoped creates in the same Plan get numbers 1 and 2. A third in another Plan gets 1. A Run Decision without a Plan is numbered per project.
2. `displayId` is `D01`, and `planKey` is the Plan's key.
3. Create writes revision 1 with the text fields.
4. Update with a changed `decisionMarkdown` and a `revisionNote` writes revision 2 and sets `currentRevision` to 2. Update with only `status` writes no revision. Update with an unchanged `title` writes no revision.
5. Transitions: `proposed→accepted` OK and sets `decidedAt`; `accepted→proposed` → `projects/decision-transition-invalid`; `rejected→accepted` → invalid; `accepted→superseded` without `supersededById` → existing error; with a target in another project → `projects/decision-supersede-invalid`.
6. Create with status `superseded` → invalid with `from: 'new'`.
7. Imported accepted create: `provenance: 'imported'`, `decidedAt` null.
8. By number: `D02` and `2` both resolve; `D99` → `projects/decision-number-unknown`.
9. Delivery-db integration (add to 04a's integration file): concurrent creates in one Plan (`Promise.all` of 5) end with numbers 1–5, none duplicated.

## Done when

- `pnpm --filter @876/projects-api exec vitest run <the decision test files>` passes. Observed.
- `pnpm test:api:delivery-db -- <04a integration file>` passes. Observed, or could not run here.
- `pnpm --filter @876/projects exec vitest run src/types` passes. Observed.
- API types: not checked on this host. Re-read for BigInt/number and the `plan` include.

## Not in this brief

References (04c). History, impact and checks routes (04d). SDK resource and MCP (04e).

## Report

`plans/preferences-and-planning-records/reports/04b-decision-service-report.md`.

# Phase 4c: Decision references and mentions

Size: M. Worker: Gemini (agy2). Parent: `briefs/04-decisions.md`, section "References (04c)". Depends on 04b (accepted).

## Goal

Decisions can be linked to Plans, phases, Briefs, Issues, Goals, doc pages, software entities, code paths, pull requests, executions, reports and other Decisions. Links can be listed from either side. `[[decision:D08]]` mentions in Brief and Plan bodies become links automatically. Proven by the tests below.

## Context

- Prisma `DecisionReference` (04a): `id, tenantId, decisionId, targetType, targetId, targetBlockId ('' default), relation, pinnedRevision?, provenance, createdByUserId?, createdByExecutionId?, createdAt`, unique `(decisionId, targetType, targetId, targetBlockId, relation)`. Id prefix `generateId('decisionReference')`.
- Target tables: see the table in `briefs/04-decisions.md` §Context. Each has `id` and `tenant_id`. In Prisma: `prisma.plan`, `prisma.planPhase`, `prisma.brief`, `prisma.issue`, `prisma.goal`, `prisma.docsPage`, `prisma.softwareEntity`, `prisma.codePullRequest`, `prisma.decision`, `prisma.execution`, `prisma.executionReport`, `prisma.repository`. Check the exact client accessor names in the generated client (`grep -n "get docsPage\|get codePullRequest" apps/api/src/db/generated/prisma/internal/class.ts`).
- Glob matching: `matchesGuidancePath(patterns, paths)` and `guidanceGlobToRegExp(glob)` in `sdk/src/guidance/paths.ts`, exported from `@876/projects/guidance` (check with `grep -n "paths" sdk/src/guidance/index.ts`).
- Brief writes: `createBrief(organizationId, runId, body)` (~396) and `updateBrief(organizationId, briefId, body)` (~543) in `delivery.plan-service.ts`. The Brief body field is `bodyMarkdown`. The Run (with `projectId`, `planId`) is resolved in `createBrief`. In `updateBrief`, read the run from `existing.runId` if needed.
- Plan writes: `create(organizationId, projectRef, input)` (~271) and `update(organizationId, projectRef, planId, input)` (~360) in `apps/api/src/modules/plans/plans.service.ts`. Both create a revision whose Markdown body is `body.bodyMarkdown` (or a body resolved by `resolveRevisionContent`). Use the final Markdown body of the revision written; read the code to find the variable.
- Decision service and repository after 04b.

## Scope

You may change only:

- `sdk/src/decision-mentions.ts` (new) and its test
- `sdk/src/types.ts` (reference schemas only)
- `sdk/package.json` and `sdk/public-exports.json` (one subpath export `./decision-mentions` if the SDK requires explicit subpaths; follow how `./preferences` is exported)
- `apps/api/src/modules/delivery/delivery.decision-references.ts` (new) and its test
- `delivery.repository.ts` (reference functions)
- `delivery.routes.ts` and `delivery.controller.ts` (three routes)
- `delivery.plan-service.ts` (two calls in `createBrief` and `updateBrief`)
- `apps/api/src/modules/plans/plans.service.ts` (two calls in `create` and `update`)

## Steps

1. **SDK schemas** in `types.ts`:

```ts
export const decisionTargetTypeSchema = z.enum([
  'plan', 'phase', 'brief', 'issue', 'goal', 'doc', 'software-entity',
  'code-path', 'pull-request', 'decision', 'execution', 'report',
])
export const decisionRelationSchema = z.enum([
  'governs', 'implements', 'documents', 'supports', 'conflicts-with',
])
export const decisionReferenceInputSchema = z.strictObject({
  targetType: decisionTargetTypeSchema,
  targetId: z.string().trim().min(1).max(1000),
  targetBlockId: z.string().trim().max(200).optional(),
  relation: decisionRelationSchema,
  pinRevision: z.boolean().optional(),
})
export const decisionReferenceRemoveSchema = z.strictObject({
  targetType: decisionTargetTypeSchema,
  targetId: z.string().trim().min(1).max(1000),
  relation: decisionRelationSchema,
})
export const decisionReferenceSchema = z.object({
  object: z.literal('projects.decision-reference'),
  id: z.string(),
  decisionId: z.string(),
  targetType: decisionTargetTypeSchema,
  targetId: z.string(),
  targetBlockId: z.string(),
  relation: decisionRelationSchema,
  pinnedRevision: z.number().int().nullable(),
  provenance: z.enum(['native', 'imported', 'parsed']),
  createdAt: z.number(),
})
export const decisionReferencesSchema = z.object({
  references: z.array(decisionReferenceSchema),
  referencedBy: z.array(decisionReferenceSchema),
})
export const appliedDecisionSchema = z.object({
  reference: decisionReferenceSchema,
  decision: decisionSchema,
})
export type DecisionReference = z.infer<typeof decisionReferenceSchema>
```

2. **Mention parser** `sdk/src/decision-mentions.ts`:

```ts
export type DecisionMention = { planKey: string | null; number: number }

const MENTION = /\[\[decision:(?:([A-Za-z0-9][A-Za-z0-9_-]*)\/)?D?0*(\d{1,4})\]\]/gi

/** `[[decision:D08]]`, `[[decision:8]]`, `[[decision:PLAN-KEY/D08]]`; deduplicated, in order. */
export function parseDecisionMentions(markdown: string): DecisionMention[] {
  const seen = new Set<string>()
  const out: DecisionMention[] = []
  for (const match of markdown.matchAll(MENTION)) {
    const mention = { planKey: match[1] ?? null, number: Number(match[2]) }
    const key = `${mention.planKey ?? ''}/${mention.number}`
    if (mention.number < 1 || seen.has(key)) continue
    seen.add(key)
    out.push(mention)
  }
  return out
}
```

   Mentions inside fenced code blocks are still parsed (accepted simplification; note it in the report).

3. **Repository** (`delivery.repository.ts`):
   - `upsertDecisionReference(row)`: upsert on the unique key, setting `pinnedRevision` and `provenance` on update.
   - `deleteDecisionReferences(tenantId, decisionId, targetType, targetId, relation)`: deletes every block id.
   - `listDecisionReferences(tenantId, decisionId)`.
   - `listReferencesToTarget(tenantId, targetType, targetId, relation?)`.
   - `listCodePathReferences(tenantId, repositoryId)`: `targetType: 'code-path'`, `targetId startsWith '<repositoryId>:'`.
   - `deleteParsedReferencesExcept(tenantId, targetType, targetId, keepDecisionIds: string[])`: deletes `provenance: 'parsed'` rows for that target whose `decisionId` is not in the list.
   - `targetExists(tenantId, targetType, targetId)`: a `findFirst({ where: { id, tenantId }, select: { id: true } })` on the matching model. For `code-path`, split on the first `:`; the repository part must exist and the path part must be non-empty.
4. **Service** `delivery.decision-references.ts`:
   - `updateDecisionReferences(organizationId, decisionId, body: { add?: RefInput[]; remove?: RefRemove[] }, actor: { userId: string | null; executionId: string | null })`:
     1. Resolve the tenant (`resolveEnabledTenant`) and load the Decision (`projects/decision-not-found`).
     2. For each `add`: if `relation === 'conflicts-with'` and `targetType !== 'decision'`, or `!targetExists`, return `projects/decision-reference-invalid` with `{ targetType, targetId }`. A `decision` target must also be in the same `projectId`. Upsert with `pinnedRevision: pinRevision ? decision.currentRevision : null` and `provenance: 'native'`.
     3. Then apply `remove`.
     4. Return `listForDecision(...)`.
   - `listForDecision(organizationId, decisionId)` → `{ references, referencedBy }`. `referencedBy` = `listReferencesToTarget(tenantId, 'decision', decisionId)`.
   - `listForTarget(organizationId, { targetType, targetId, relation? })` → `appliedDecisionSchema[]`. For `code-path`, `targetId` is `"<repositoryId>:<path>"`: load `listCodePathReferences(tenantId, repositoryId)` and keep those where `matchesGuidancePath([glob], [path])`. Other types use `listReferencesToTarget`. Attach each Decision (serialized).
   - `syncDecisionMentions(tenantId, source: { targetType: 'brief' | 'plan'; targetId: string; projectId: string; planId: string | null; markdown: string }, actor)`:
     1. Parse the mentions.
     2. Resolve each one: with a `planKey`, find the Plan by `(projectId, key)`, then `retrieveDecisionByNumber`; without one, use `source.planId` if set, else project-scoped numbering (`planId` null, `projectId`).
     3. Upsert `{ relation: 'governs', provenance: 'parsed' }` for resolved Decisions.
     4. `deleteParsedReferencesExcept(..., resolvedIds)`.

     Never throws: wrap the body in `try` and log with the module's existing logger (find it in nearby services) on error.
5. **Routes** (with the existing middleware pair `[requireInternalKey, requireModules('delivery')]`):
   - `PATCH /delivery/decisions/:decisionId/references` → `updateDecisionReferences`. Body is parsed with `z.strictObject({ add: z.array(decisionReferenceInputSchema).max(50).optional(), remove: z.array(decisionReferenceRemoveSchema).max(50).optional() })`. The actor is the acting user as in 04b, and `executionId` comes from an optional body field `executionId` (add it to the strict object).
   - `GET /delivery/decisions/:decisionId/references` → `listForDecision`.
   - `GET /delivery/decision-references?targetType&targetId&relation` → `listForTarget`.
6. **Mention hooks.**
   - After a successful `createBrief` and `updateBrief` (when `bodyMarkdown` changed), call `await syncDecisionMentions(tenantId, { targetType: 'brief', targetId: brief.id, projectId: run.projectId, planId: run.planId ?? null, markdown: brief.bodyMarkdown }, …)`.
   - After a successful plan `create` and `update` that wrote a revision with a Markdown body, call it with `{ targetType: 'plan', targetId: plan.id, projectId, planId: plan.id, markdown }`.
   - Use the tenant id the function already resolved.

## Tests to write

1. `decision-mentions.test.ts`: the three forms, deduplication, `D00` ignored, and multiple mentions in order.
2. Service tests (mock the repository):
   - add a `governs` link to a Brief;
   - add `conflicts-with` to an Issue → `projects/decision-reference-invalid`;
   - add to a missing target → invalid;
   - `pinRevision` stores `currentRevision`;
   - remove deletes;
   - `referencedBy` lists links from other Decisions;
   - a code-path link `repo1:apps/api/**` applies to `repo1:apps/api/src/x.ts` but not `repo1:sdk/x.ts` or `repo2:apps/api/x.ts`;
   - `syncDecisionMentions` adds `parsed` links for `[[decision:D01]]` and `[[decision:OTHER/D02]]`, removes a parsed link no longer mentioned, keeps `native` links, and swallows a repository error.
3. Delivery-db integration (extend the 04a file): upserting the same reference twice keeps one row.

## Done when

- `pnpm --filter @876/projects exec vitest run src/decision-mentions.test.ts` passes. Observed.
- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.decision-references.test.ts <plus any touched brief or plan tests>` passes. Observed.
- Delivery-db integration passes, or could not run here.

## Not in this brief

History, impact, checks (04d). SDK resource methods and MCP (04e). Docs pages calling `syncDecisionMentions` (Phase 10).

## Report

`plans/preferences-and-planning-records/reports/04c-decision-references-report.md`.

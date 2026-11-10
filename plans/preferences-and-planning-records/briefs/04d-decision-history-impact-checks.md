# Phase 4d: Decision history, impact and consistency checks

Size: S. Worker: Gemini (agy2). Parent: `briefs/04-decisions.md`, section "Impact, history and checks (04d)". Depends on 04c (accepted).

## Goal

For any Decision, 876 can show its revision history and supersede chain, list everything that may need review if it changes, and run deterministic consistency checks across a project. All read-only. Proven by the tests below.

## Context

- Repository functions after 04b/04c: `retrieveDecision`, `listDecisionReferences`, `listReferencesToTarget`, `targetExists`; Prisma `DecisionRevision`.
- Briefs: `prisma.brief` with `status` (values in `BRIEF_STATUSES`, `sdk/src/delivery-enums.ts`; terminal ones are `completed`, `failed`, `superseded`) and `title`.
- Titles for impact items:
  - `plan.title`, `planPhase.title`, `brief.title`, `goal.name` (check the field), `docsPage.title` (check), `softwareEntity.name` (check), `codePullRequest.title` (check);
  - for `issue`, use `identifier` + `title` (check the Issue model fields: `grep -n "identifier\|title" apps/api/prisma/schema/issue.prisma | head`).
- `delivery.decision-references.ts` (04c) for the service file pattern.

## Scope

You may change only: `apps/api/src/modules/delivery/delivery.decision-insights.ts` (new) and its test, `delivery.repository.ts` (two read functions), `delivery.routes.ts` and `delivery.controller.ts` (three routes), and `sdk/src/types.ts` (three schemas).

## Steps

1. **SDK schemas**:

```ts
export const decisionRevisionSchema = z.object({
  object: z.literal('projects.decision-revision'),
  id: z.string(),
  decisionId: z.string(),
  revision: z.number().int(),
  title: z.string(),
  decisionMarkdown: z.string(),
  rationaleMarkdown: z.string(),
  contextMarkdown: z.string(),
  alternatives: decisionAlternativesSchema,
  consequencesMarkdown: z.string(),
  verificationMarkdown: z.string(),
  note: z.string().nullable(),
  createdByUserId: z.string().nullable(),
  createdByExecutionId: z.string().nullable(),
  createdAt: z.number(),
})
export const decisionHistorySchema = z.object({
  revisions: z.array(decisionRevisionSchema),
  supersedes: z.array(decisionSchema),
  supersededBy: decisionSchema.nullable(),
})
const impactItem = z.object({
  type: decisionTargetTypeSchema,
  id: z.string(),
  label: z.string(),
  status: z.string().nullable(),
  relation: decisionRelationSchema,
})
export const decisionImpactSchema = z.object({
  decisionId: z.string(),
  docs: z.array(impactItem), briefs: z.array(impactItem), issues: z.array(impactItem),
  goals: z.array(impactItem), plans: z.array(impactItem), phases: z.array(impactItem),
  softwareEntities: z.array(impactItem), codePaths: z.array(impactItem),
  pullRequests: z.array(impactItem), conflicts: z.array(impactItem),
})
export const decisionCheckSchema = z.object({
  code: z.enum(['conflicting-accepted', 'supersede-chain-broken', 'superseded-without-successor', 'dangling-reference', 'duplicate-source']),
  decisionId: z.string(),
  detail: z.string(),
})
```

2. **Repository**:
   - `listDecisionRevisions(tenantId, decisionId)`, newest first;
   - `listProjectDecisionsWithReferences(tenantId, projectId)`: all Decisions of the project, with their references (`include: { references: true, plan: { select: { key: true } } }`).
3. **Service** `delivery.decision-insights.ts`:
   - `decisionHistory(organizationId, decisionId)`: revisions; `supersedes` = Decisions whose `supersededById` equals this id; `supersededBy` = the Decision at `supersededById` or null.
   - `decisionImpact(organizationId, decisionId)`:
     - load the references of this Decision plus `referencedBy` with relation `conflicts-with`;
     - for each reference, look up its label and status from the target table (`targetExists`-style lookups selecting the label fields);
     - drop Briefs in a terminal status;
     - sort the rest into the arrays (`doc → docs`, `brief → briefs`, `issue → issues`, `goal → goals`, `plan → plans`, `phase → phases`, `software-entity → softwareEntities`, `code-path → codePaths` (label = the path part), `pull-request → pullRequests`, and `decision` with `conflicts-with` → `conflicts`, only when the other Decision is `accepted`);
     - `execution` and `report` targets are not listed;
     - missing targets are skipped (they show up in checks instead).
   - `decisionChecks(organizationId, projectId)`. Using `listProjectDecisionsWithReferences`, produce:
     - `conflicting-accepted`: an accepted Decision with a `conflicts-with` reference to another accepted Decision; report once per pair, with the smaller id as `decisionId`. Detail: `Conflicts with {displayId of the other}.`
     - `supersede-chain-broken`: `supersededById` equals its own id, or points to a `rejected` Decision. Detail: `Superseded by {displayId}, which is rejected.` or `Supersedes itself.`
     - `superseded-without-successor`: status `superseded` and `supersededById` null. Detail: `Superseded, but no successor is recorded.`
     - `dangling-reference`: a reference whose target no longer exists. Detail: `Links to a missing {targetType} {targetId}.`
     - `duplicate-source`: two or more Decisions with the same non-null `sourceRef`; report each. Detail: `Same source as {other displayIds}.`

     The detail strings are agent-facing; use them exactly. No model calls.
4. **Routes**:
   - `GET /delivery/decisions/:decisionId/revisions` → `decisionHistory`;
   - `GET /delivery/decisions/:decisionId/impact` → `decisionImpact`;
   - `GET /delivery/projects/:projectId/decisions/checks` → `decisionChecks`. Register it **before** any `/delivery/projects/:projectId/decisions/:x` route, if one exists.

## Tests to write

1. History: three revisions come back newest first, with `supersedes` and `supersededBy` filled.
2. Impact: a Decision linked to a doc, an open Brief, a completed Brief, an Issue and a code path returns doc 1, briefs 1 (open only), issues 1 and codePaths 1, with the path as label. A `conflicts-with` link from an accepted Decision appears in `conflicts`; from a proposed one it does not.
3. Checks: one case per finding code, with exact detail strings, and a clean project returns `[]`.

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.decision-insights.test.ts` passes. Observed.
- `pnpm --filter @876/projects exec vitest run src/types` passes. Observed.

## Not in this brief

SDK resource and MCP (04e). UI (Phase 12). Docs staleness (Phase 10).

## Report

`plans/preferences-and-planning-records/reports/04d-decision-history-impact-checks-report.md`.

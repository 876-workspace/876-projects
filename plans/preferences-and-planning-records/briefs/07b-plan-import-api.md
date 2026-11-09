# Phase 7b: Plan import API

Size: M. Worker: Gemini (agy2). Index: `briefs/07-folder-import-export.md`. Depends on 07a (accepted).

## Goal

`POST /v1/organizations/:organizationId/delivery/projects/:projectId/plan-imports` turns a parsed planning folder into 876 records idempotently: Plan, phases, Run, Briefs with parents, imported Decisions, and imported Executions with reports. Records edited in 876 since the last import are reported as conflicts. With `dryRun`, nothing is written. Proven by the tests below.

## Context

- `parsePlanningFolder(files)` (`@876/projects/planning-folder`, 07a).
- Plans: `create(organizationId, projectRef, input)` and `update(organizationId, projectRef, planId, input)` (`apps/api/src/modules/plans/plans.service.ts` ~271, ~360). `Plan.sourceRef` exists; check `planCreateSchema` for `sourceRef` and `kind` (use the kind used for delivery plans; check the allowed values and pick the one that is not `implementation`, because Issue Plans are revised through `issue_plan_upsert`).
- Phases: `createPhase(organizationId, projectRef, planId, input)` (`apps/api/src/modules/plans/plan-phases.service.ts` ~184); the input has `number` and `title` (check `PlanPhaseCreateInput`).
- Issues: if `body.issue` is absent, create one through the issues service (find `create` in `apps/api/src/modules/issues`), titled with the plan title.
- Runs: `createRun(organizationId, issueRef, body)` (`delivery.service.ts` ~450; body `createRunBodySchema` with `title`, `sourceRef`, `planId`, `executionPattern`). Use `title` = the plan title, `sourceRef` = `plan-import:<plan sourceRef>`, `executionPattern: 'orchestrated'`.
- Briefs: `createBrief(organizationId, runId, body)` and `updateBrief` (`delivery.plan-service.ts`); body fields include `key`, `title`, `bodyMarkdown`, `phaseId`, `size`, `parentBriefId`, `parentSections`, `scopePaths`, `forbiddenPaths`, `kind`. Brief keys are unique per Run, so the key is the idempotency key.
- Dependencies: `createDependency` (`delivery.plan-service.ts`; `fromType`, `fromId`, `toType`, `toId`), using the direction semantics existing code uses for "B depends on A".
- Decisions: `createScopedDecision(organizationId, { planId }, body, options)` (`delivery.phase-service.ts`), with body `provenance: 'imported'`, `sourceRef`, `status`, ADR fields (04b), and `updateDecision`. Find by `sourceRef`: add `repository.findDecisionBySourceRef(tenantId, sourceRef)`.
- Executions: `createExecution(organizationId, runId, body, options)` (`delivery.execution-service.ts` ~341; check `CreateExecutionBody` for `briefId`, `role`, `harnessKey`, `rawModelIdentifier`, `reasoningEffort`, `sourceRef`, `status`, and an identity-source field such as `identitySources`). Reports: `createExecutionReport(organizationId, executionId, body)` (`delivery.report-service.ts`), whose `sourceRef` is unique per execution.
- Errors: `projects/plan-import-invalid` (exact message in `guidance/errors.md`).

## Scope

You may change only: `apps/api/src/modules/delivery/delivery.plan-import.ts` (new) and its test, `delivery.routes.ts` and `delivery.controller.ts` (one route), `delivery.repository.ts` (`findDecisionBySourceRef`, plus a Plan lookup by `sourceRef` if needed), `apps/api/src/http/errors.ts`, `sdk/src/types.ts` (`planImportResultSchema`), and `sdk/src/resources/delivery.ts` (one method).

## Steps

1. **Body**: `z.strictObject({ files: z.array(z.strictObject({ path: z.string().min(1).max(500), content: z.string().max(500000) })).max(500), folder: z.string().min(1).max(200), issue: z.string().min(1).optional(), dryRun: z.boolean().optional(), lastImportedAt: z.number().int().optional() })`. `folder` is the folder name (for example `agent-delegation`), used in `sourceRef` values: `plan:<folder>`, `brief:<folder>/<key>`, `decision:<folder>/D<nn>`, `report:<folder>/<path>`.
2. **Parse**. If `parsed.plan` is null, return `projects/plan-import-invalid` with `{ reason: 'plan.md is missing.' }`.
3. **Result type**:

```ts
type Item = { path: string; kind: 'plan' | 'phase' | 'brief' | 'decision' | 'report' | 'execution'; action: 'created' | 'updated' | 'unchanged' | 'staged' | 'conflict'; id: string | null; reason?: string }
type PlanImportResult = { planId: string | null; runId: string | null; issueId: string | null; items: Item[]; problems: { path: string; message: string }[] }
```

4. **Plan**: find by `sourceRef` in the project.
   - None → create (`kind` per Context, `title`, `bodyMarkdown`, `sourceRef`).
   - Exists, `updatedAt > lastImportedAt` (when given) and the body differs → `conflict` (no write), reason `Edited in 876 since the last import.`.
   - Exists and the body differs → update (a new revision).
   - Otherwise `unchanged`.
5. **Issue and Run**: `body.issue`, or the Issue of an existing Run with `sourceRef = plan-import:<plan sourceRef>`, or a new Issue. Find or create the Run by `sourceRef`.
6. **Phases**: one per phase Brief (`letter === null`, not shared rules), with `number` and `title` from the Brief title, without any `Phase NN:` or `NN —` prefix. Find by `(planId, number)`; create when missing, otherwise `unchanged`. Titles are never overwritten (876 is authoritative).
7. **Briefs** in two passes. Phase Briefs and shared rules first, then children (so parents exist).
   - Find by `(runId, key)`. Missing → create with `phaseId` (the phase of its number), `size`, `parentBriefId` (resolved from `parentKey`), `parentSections`, `scopePaths`, `forbiddenPaths`, `kind: 'implementation'` (`other` for shared rules), title, body and `status: 'ready'`.
   - Exists with an Execution and a different body → `conflict` (reason `The Brief has run; create a new Brief instead.`).
   - Exists without an Execution and a different body → update.
   - Else `unchanged`.
   - Then create the `dependsOn` dependencies (idempotent; skip existing).
8. **Decisions** by `sourceRef`. Create through `createScopedDecision` with `{ planId }`, `title`, `decisionMarkdown = sections.decision || body`, `rationaleMarkdown = sections.rationale`, `contextMarkdown`, `consequencesMarkdown`, `verificationMarkdown`, `status`, `provenance: 'imported'`, `sourceRef`. The Decision's `number` should equal the file's number:
   - add an optional `number` to the create path, used only when `provenance === 'imported'`; it fails with `projects/plan-import-invalid` (`{ reason: 'Decision D<nn> already exists with another source.' }`) when taken;
   - **create in ascending file order** so numbers line up.

   After all Decisions exist, set `supersededById` for files with `supersedes` through `updateDecision`. Existing ones follow the plan's conflict and update rules, comparing `decisionMarkdown`.
9. **Reports**: the Brief is found by `briefKey`; otherwise stage the report with reason `No Brief with key <key>.`.
   - With `worker`: find or create the imported Execution by `sourceRef = report:<folder>/<path>#<attempt>`, with `{ briefId, role: 'implementer', harnessKey: worker.harness, rawModelIdentifier: worker.model, reasoningEffort: worker.effort, status: status === 'complete' ? 'completed' : status === 'blocked' ? 'failed' : 'running' }`, identity source `report` (use the field `CreateExecutionBody` offers; if none exists, record it in `runtimeConfiguration` as `{ importedFrom: 'report' }` and say so). Then create the report with `sourceRef` = the report path, status `final` for complete (with `result`), else `partial`.
   - Without `worker`: `staged`, reason `No worker recorded; attach it to the right execution in 876.`.
10. **`dryRun`**: run the same lookups and comparisons, but replace every write with an `action` prediction (`created`/`updated`) and no id. Structure the code so each step has `plan(…)` and `apply(…)` halves, or pass a `write` flag. Keep it simple and tested.
11. **Route**: `POST /delivery/projects/:projectId/plan-imports` (delivery middleware pair). SDK method `delivery.planImports.create(org, projectId, body)` with `planImportResultSchema`.

## Tests to write

Mock the services, or use the delivery-db integration where the setup exists. Prefer integration for the end-to-end case.

1. A minimal folder (`plan.md`, 2 phase Briefs, 1 child, 2 Decisions with the second superseding the first, one report with a worker and one without) creates everything with the right parents, numbers, supersede link, imported Execution and staged report.
2. A re-import gives all `unchanged`.
3. Editing the Plan in 876 and then re-importing with `lastImportedAt` gives a plan `conflict`.
4. A Brief with an Execution and a changed file gives a brief `conflict`.
5. `dryRun` writes nothing and predicts `created` for each item.
6. Missing `plan.md` gives `projects/plan-import-invalid`.

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.plan-import.test.ts` passes. Observed.
- The delivery-db integration test passes, or could not run here.

## Not in this brief

CLI, manifest file and MCP (07c). Export (07c).

## Report

`plans/preferences-and-planning-records/reports/07b-plan-import-api-report.md`.

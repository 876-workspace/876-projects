# Phase 5c: Brief Context Builder and phase progress

Size: M. Worker: Gemini (agy2). Parent: `briefs/05-briefs-and-context.md`, section "Context Builder (05c)" and "Phase progress (05c)". Depends on 05b (accepted).

## Goal

A worker's `brief_context` contains everything it needs and nothing it does not: the rule for its Brief size, the parent sections it implements, the run's shared rules, its binding Decisions at their pinned revisions, notes from the phases it depends on, and its settings. Plan phases show derived progress. Proven by the API tests below.

## Context

- `getBriefContext(organizationId, briefId, options)` (`apps/api/src/modules/delivery/delivery.context-service.ts`). Read the whole function: it loads `briefRow`, the Run, steps, Briefs (`listBriefsByRun`), Decisions, dependencies (`listDependenciesByRun`), criteria and checks. It builds `markdown` with `formatBrief(…)`, then 02b appends the model-guidance block and 05b adds `snapshot`.
- Section matching: `normalize` and heading parsing in `sdk/src/guidance/contracts.ts` (03a; `headings` is private). In this brief, export a new helper `extractSections(markdown, headingNames: string[]): { heading: string; text: string | null }[]` from `contracts.ts`, reusing the same `normalize` and heading regex. A heading matches by normalized equality; `text` = the lines after it until the next heading of the same or a higher level, trimmed; `null` when not found.
- Reports: `reports.latestFinalReportForBrief(tenantId, runId, briefId)` (used in `getBriefContext` for predecessors). Report sections: `reportSectionsForKind('implementation')` (03a); the keys are `not-done` and `handoff`, matched by heading or synonyms. For synonym matching, use the section objects' `heading` + `synonyms` with `extractSections` (pass all names and keep the first found).
- Decisions: `serializeDecision` (with `displayId`, `status`, `supersededById`, `currentRevision`), `retrieveDecision`.
- Settings line: the format is `runtime-text.md` §1 (built in 01d by the MCP `settingsLine`, which needs features). Here the API produces it without feature filtering, through the same formatting rule. Implement a small `settingsLineFor(preferences)` in the context service using `findPreferenceDefinition(...).agentLabel/display`. Do not import from `mcp/`.
- Phase serialization: `buildBriefPhaseContext` (`apps/api/src/modules/delivery/delivery.phase-context.ts` ~227) and the plan phase list serializer (find where `planPhaseSchema` objects are built; `grep -rn "projects.plan-phase'" apps/api/src`). SDK `planPhaseSchema` (`sdk/src/plan-phases.ts`).
- Texts: `guidance/runtime-text.md` §12. Copy every fixed sentence exactly.

## Scope

You may change only: `sdk/src/guidance/contracts.ts` (one export) and its test, `delivery.context-service.ts`, `delivery.phase-context.ts` and the plan phase serializer, `sdk/src/types.ts` (`briefContextSchema` fields), `sdk/src/plan-phases.ts` (`progress`), and tests.

## Steps

1. `extractSections` in `contracts.ts`, with tests.
2. **SDK** `briefContextSchema` gains:
   - `size: z.enum(['small', 'medium', 'large']).nullable().optional()`
   - `parent: z.object({ id: z.string(), key: z.string(), title: z.string(), sections: z.array(z.object({ heading: z.string(), text: z.string().nullable() })) }).nullable().optional()`
   - `sharedRules: z.string().nullable().optional()`
   - `bindingDecisions: z.array(z.object({ id: z.string(), displayId: z.string().nullable(), title: z.string(), revision: z.number().int(), text: z.string(), supersededBy: z.object({ id: z.string(), displayId: z.string().nullable() }).nullable() })).optional()`
   - `dependencyNotes: z.array(z.object({ briefKey: z.string(), heading: z.string(), text: z.string() })).optional()`
   - `settings: z.array(resolvedPreferenceSchema).optional()`
3. **Context builder** in `getBriefContext`, after the existing payload is built and **before** the 02b model-guidance block is appended:
   - `size` = `briefRow.size ?? null`.
   - `parent`: when `briefRow.parentBriefId` is set, load the parent with `retrieveBrief` and use `extractSections(parent.bodyMarkdown, briefRow.parentSections)`.
   - `sharedRules`: from the already loaded Run Briefs, the one with `key === 'shared-rules'` (not this Brief), `bodyMarkdown.slice(0, 20000)`, else null.
   - `bindingDecisions`: from `snapshot.decisions` (05b). If there is no snapshot, use the references of this Brief plus the accepted phase Decisions at their `currentRevision`. Load each Decision; skip ones that are gone. `text` = `decisionMarkdown.slice(0, 1000)`. `revision` = the snapshot revision. If the Decision is now `superseded` and has `supersededById`, `supersededBy` = that Decision's `{ id, displayId }`.
   - `dependencyNotes`: the Briefs this Brief depends on (from the loaded dependencies, using the existing direction semantics). For each, take the latest final report, `extractSections(report.bodyMarkdown, [<not-done heading + synonyms>])`, keep the first found, and do the same for `handoff`. Each becomes `{ briefKey, heading: <the template heading 'Not done' / 'Notes for the orchestrator'>, text: text.slice(0, 1500) }`.
   - `settings` = `snapshot?.preferences ?? (await agentPreferences(organizationId, run.projectId))`.
   - Markdown: append the §12 blocks in order (Size, Parent Brief, Shared rules, Binding Decisions, From earlier phases, Settings for this Brief), each only when it has content, using the exact fixed sentences.
4. **Phase progress**: in the phase serializers, add `progress: { briefs, completed, failed, open }`, counted from the phase's Briefs (load them with one query per phase list: `groupBy` on status where `phaseId in (...)`, or reuse a loaded list). `open` counts every status except `completed`, `failed` and `superseded`. Add `progress` to `planPhaseSchema` as `.optional()`.

## Tests to write

1. `extractSections`: a found section, a missing one (null), and nested headings stopping at the same level.
2. Context for a small child Brief with parent sections `['B']`, a `shared-rules` Brief in the Run, a snapshot pinning D02 at revision 1 (now superseded by D03), and a dependency whose final report has `## Not done` and `## Notes for the orchestrator`. Assert every payload field, and the exact Markdown blocks including the size sentence for `small` and the superseded suffix.
3. A missing parent section prints the "Section not found" line.
4. Phase progress counts for a phase with completed, failed, running and superseded Briefs.

## Done when

- `pnpm --filter @876/projects exec vitest run src/guidance/contracts.test.ts src/plan-phases` passes. Observed.
- `pnpm --filter @876/projects-api exec vitest run <context-service and phase-context tests>` passes. Observed.

## Not in this brief

UI (Phase 12). Delegation enforcement (Phase 06).

## Report

`plans/preferences-and-planning-records/reports/05c-brief-context-builder-report.md`.

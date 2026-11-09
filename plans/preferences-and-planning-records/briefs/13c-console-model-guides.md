# Phase 13c: Console: create guidance and edit model guides

Size: M. Worker: Gemini (agy2), working in `/root/projects/876` (or the 13a worktree) on `feat/projects-model-guidance`. Parent: `briefs/13-cloud-model-guidance.md`. Depends on 13a and 13b (accepted).

## Goal

A Console operator with `guidance.draft` can create a new guidance artifact, including kind `model-guide`. For model guides, the editor shows three targeting fields (model developers, model families, models). Proven by the Console guidance tests.

## Context

- `packages/projects-hosted/src/guidance-admin.ts`: `createGuidanceAdminClient(options)` returns `{ list, retrieve, draft, release, preview }` built on `client.guidanceAdmin` (Community SDK admin resource). That resource has `create(org, input: GuidanceArtifactInput)`.
- `apps/console/src/features/apps/guidance/guidance-model.ts`:
  - `GuidanceApplicability` (~31): add three fields;
  - `RevisionDraftFields` (~133);
  - `buildRevisionInput(fields)` (~165; maps strings through `parseList`).
- `apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts`: `authorize(slug, permission)`, `refresh(appSlug)`, `saveDraftAction` (pattern to copy).
- `apps/console/src/app/(app)/apps/[slug]/guidance/_components/guidance-editor.tsx`: state per applicability field, `Field` rows (~161 for harnesses), and the `fields` object passed to `saveDraftAction`. Find how the editor knows the artifact (props from `[...guidanceSlug]/page.tsx`). If the artifact's `kind` is not passed, add a `kind: string` prop from the page.
- `apps/console/src/app/(app)/apps/[slug]/guidance/page.tsx`: list page with a header link to `preview` (~77).
- Guidance kinds after Phase 02: `core, rule, guide, harness-guide, model-guide, reference, template, preference, skill, troubleshooting`.
- Existing tests: `_actions.test.ts` and `_components/guidance-ui.test.tsx`. Follow their style.

## Scope

You may change only:

- `packages/projects-hosted/src/guidance-admin.ts` (+ test)
- `apps/console/src/features/apps/guidance/guidance-model.ts` (+ its test, if any)
- `apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts` (+ test)
- `apps/console/src/app/(app)/apps/[slug]/guidance/_components/guidance-editor.tsx`
- `apps/console/src/app/(app)/apps/[slug]/guidance/_components/new-guidance-form.tsx` (new)
- `apps/console/src/app/(app)/apps/[slug]/guidance/new/page.tsx` (new)
- `apps/console/src/app/(app)/apps/[slug]/guidance/page.tsx` (one link)
- `apps/console/src/app/(app)/apps/[slug]/guidance/[...guidanceSlug]/page.tsx` (pass `kind`)
- `apps/console/src/app/(app)/apps/[slug]/guidance/_components/guidance-ui.test.tsx`

## Steps

1. **Wrapper**: add `create: (input: GuidanceArtifactInput) => admin.create(organizationId, input)` to the returned object, and export the type `GuidanceArtifactInput = Parameters<AdminResource['create']>[1]` like the existing `GuidanceRevisionInput`. Test that it forwards the organization.
2. **Model**:
   - `GuidanceApplicability` gains `modelDevelopers: string[]`, `modelFamilies: string[]` and `models: string[]`.
   - `RevisionDraftFields` gains `modelDevelopers: string`, `modelFamilies: string` and `models: string`.
   - `buildRevisionInput` maps them with `parseList`, like `harnesses`.
   - Add the exported constant `GUIDANCE_KINDS = ['core', 'rule', 'guide', 'harness-guide', 'model-guide', 'reference', 'template', 'preference', 'skill', 'troubleshooting'] as const`.
   - Add `export function buildArtifactInput(fields: { slug: string; name: string; description: string; kind: string })`. It returns `{ ok: true, input: { slug, name, description, kind, scopeType: 'system', scopeId: null, organizationId: null, ownerType: 'system' } }` or `{ ok: false, message }`, with these checks:
     - slug: `/^[a-z0-9][a-z0-9/-]{1,99}$/` → `Use a lowercase slug such as models/gemini-flash.`
     - name: 1–200 characters → `Give the guidance a name.`
     - description: 1–500 characters → `Describe the guidance in one sentence.`
     - kind: in `GUIDANCE_KINDS` → `Choose a kind.`

     These Console messages are user-facing; use them exactly.
3. **Action** `createGuidanceAction({ appSlug, fields })` in `_actions.ts`:
   1. `authorize(appSlug, 'guidance.draft')`;
   2. `buildArtifactInput`;
   3. `auth.admin.create(input)`;
   4. on API error, `{ ok: false, ...classifyApiError(error) }` (a `projects/capability-unavailable` error surfaces with its message);
   5. on success, `refresh` and return `{ ok: true, data: { slug: input.slug } }`.
4. **New guidance page**: `new/page.tsx` renders `NewGuidanceForm`, with the same breadcrumb pattern as `preview/page.tsx`. The form has fields slug, name, description and a kind select (all `GUIDANCE_KINDS`, default `guide`). On success, it navigates to `guidanceHref(slug, { slug: <new slug>, scopeType: 'system', scopeId: null })` (check `guidanceHref`'s signature in `guidance-model.ts`). The list page header gets a link `New guidance` next to the preview link.
5. **Editor**:
   - Add state for the three fields, initialised from `a?.modelDevelopers` etc.
   - Render three `Field` rows only when `kind === 'model-guide'`, under a heading "Model guide targets", with these labels:
     - `Model developers (e.g. google, anthropic)`
     - `Model families (e.g. gemini-3.8-flash, gemini-*)`
     - `Models (exact catalog keys)`
   - Add a helper line: `Guides apply broad to specific: developer, then family, then model. At least one is required.`
   - Include the three fields in the `fields` object that `save()` passes.
6. Pass `kind` from `[...guidanceSlug]/page.tsx` to the editor.

## Tests to write

1. `buildArtifactInput`: each validation message, and a valid model guide input.
2. `buildRevisionInput` maps `gemini-*, gemini-3.8-flash` into `modelFamilies: ['gemini-*', 'gemini-3.8-flash']`.
3. `createGuidanceAction`: an unauthorized operator gets forbidden, a valid input calls `create` with system scope, and an API capability error is passed through.
4. Editor UI: the three fields render only for `model-guide`, and saving sends them.

## Done when

- `pnpm --filter @876/projects-hosted test` passes. Observed.
- `pnpm --filter console exec vitest run "src/app/(app)/apps/[slug]/guidance" src/features/apps/guidance` passes. Check the Console package name in `apps/console/package.json` and list the exact command. Observed.
- No `next build`.

## Not in this brief

Creating the actual `models/gemini-flash` artifact (orchestrator, after deploy). Deployment.

## Report

`/root/projects/876-projects/plans/preferences-and-planning-records/reports/13c-console-model-guides-report.md`.

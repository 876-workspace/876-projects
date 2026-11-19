---
title: Server Guidance delivery, releases, and Console auth
summary: How 876 Console authenticates Server Guidance writes, how Projects API resolves and orders model guides, and how Brief Context enforces the inline budget.
layer: internals
kind: architecture
sources:
  - apps/console/src/lib/clients/projects/guidance.ts
  - apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts
  - packages/projects-hosted/src/guidance-admin.ts
  - apps/api/src/modules/guidance/guidance.service.ts
  - apps/api/src/modules/guidance/guidance.repository.ts
  - apps/api/src/modules/guidance/guidance.controller.ts
  - apps/api/src/modules/guidance/guidance.routes.ts
  - apps/api/src/configuration/guidance.ts
  - apps/api/src/modules/delivery/delivery.context-service.ts
replaces:
  - /root/projects/876/docs/console-server-guidance.md
---

# Server Guidance delivery, releases, and Console auth

Server Guidance separates Console authoring from Projects API enforcement using short-lived operator service tokens, optimistic concurrency on drafts and releases, and bounded inline delivery into agent Brief Context.

## Console-to-Projects authentication sequence

Console never trusts hidden UI controls or raw caller headers for operator identity. Every Server Action calls `createGuidanceAdmin(permission)` (`apps/console/src/lib/clients/projects/guidance.ts`) with a 10-second fetch timeout:

{% sequence title="Console Server Guidance write flow" actors=[{id:"console",label:"876 Console"},{id:"core",label:"Core Auth"},{id:"projects",label:"Projects Cloud API"}] %}
{% sequence-step from="console" to="console" label="Re-verify Console session + projects/guidance.* grant" sync=true /%}
{% sequence-step from="console" to="core" label="Mint 60s Projects service token with operator claim" sync=true /%}
{% sequence-step from="console" to="projects" label="Call narrow guidanceAdmin write endpoint" sync=true /%}
{% sequence-step from="projects" to="projects" label="Verify signed grant and operator guidance.* permission" sync=true /%}
{% /sequence %}

Reads (`guidance.read`) use Console's standard service credential. Writes (`guidance.draft`, `guidance.publish`) mint a 60-second Projects service credential via `createServiceCredential({ projectsGuidance: { accessToken, permission, displayName } })` bound to the `console` platform credential (`projects.platform.manage`) and the verified operator session. Projects API ignores caller-supplied operator headers or body fields and rejects unattributed writes as forbidden.

`createGuidanceAdminClient` (`packages/projects-hosted/src/guidance-admin.ts`) exposes only guidance admin endpoints (`list`, `create`, `retrieve`, `revision`, `draft`, `release`), `guidance.resolve` for preview, and AI catalog lookups (`catalogModels`, `catalogOrganizations`).

## Release pointer lifecycle

{% state-machine entity="GuidanceRevision" initial="draft" title="Server Guidance release lifecycle" %}
{% state id="draft" label="Draft" %}Saved revision with applicability and Markdown body; never delivered to live workers.{% /state %}
{% state id="canary" label="Canary" %}Assigned to `canaryRevisionId`; observable via Console Preview and explicit `channel: 'canary'` resolves only.{% /state %}
{% state id="stable" label="Stable" %}Assigned to `stableRevisionId`; active for live agent Brief Context delivery.{% /state %}
{% state id="retired" label="Retired" terminal=true %}Artifact removed from both canary and stable resolutions.{% /state %}
{% transition from="draft" to="canary" event="publish-canary" sideEffects="Updates canaryRevisionId and increments organization guidance version" /%}
{% transition from="canary" to="stable" event="promote-stable" sideEffects="Updates stableRevisionId and increments organization guidance version" /%}
{% transition from="stable" to="stable" event="rollback" sideEffects="Points stableRevisionId to an earlier released revision and increments version" /%}
{% transition from="draft" to="retired" event="retire" sideEffects="Sets status to retired (stopping canary/stable resolution) and increments version" /%}
{% transition from="canary" to="retired" event="retire" sideEffects="Sets status to retired (stopping canary/stable resolution) and increments version" /%}
{% transition from="stable" to="retired" event="retire" sideEffects="Sets status to retired (stopping canary/stable resolution) and increments version" /%}
{% transition from="draft" to="stable" event="promote-stable" allowed=false %}Revisions must be published to canary before promoting to stable.{% /transition %}
{% /state-machine %}

- **Optimistic concurrency:** `saveDraftAction` compares `baseRevisionId` against the highest existing revision (`isStaleBase`); `releaseAction` passes `expectedRevisionId` so concurrent pointer updates fail cleanly.
- **Release guards:** Promotion requires the revision to be the artifact's current canary pointer (`canary-required`); rollback only accepts a revision that was previously promoted to stable (`not-released`); protected artifacts cannot be retired (`protected`). Repeating the call that already took effect is a no-op without a second version bump or audit entry.
- **Version invalidation:** `GET /v1/organizations/:organizationId/guidance/version` sets `Cache-Control: private, max-age=5` (`apps/api/src/modules/guidance/guidance.controller.ts`) and increments monotonically on every release action.

## Runtime resolution and Brief Context inline budget

`modelGuidanceForExecution` (`apps/api/src/modules/guidance/guidance.service.ts`) resolves `model-guide` artifacts for an execution:

1. Checks `modelGuidanceEnabled(organizationId)` via runtime capabilities. In Projects Community where `modelGuidance` is false, returns `{ model: null, guidance: [], status: 'disabled' }` without emitting errors, while admin authoring endpoints reject with `projects/capability-unavailable`.
2. Resolves model identity (`modelKey`, `modelFamily`, `modelDeveloper`) from execution metadata and AI catalog. If unresolved, returns `status: 'unresolved'`.
3. Resolves on `channel: 'stable'` and `role: 'worker'` only (canary never leaks into Brief Context).
4. Deduplicates by artifact `slug` and orders results broad-to-specific (`developer` → `family` → `model` → alphabetical `slug`) via `sortModelGuides`.

### Inline character budget and overflow handling

`delivery.context-service.ts` formats resolved model guidance into Brief Context using `modelGuidanceInlineBudget()` (`apps/api/src/configuration/guidance.ts`, configurable via `MODEL_GUIDANCE_INLINE_CHARS`, default `6000`):

- **Within budget:** Mandatory guide bodies (`enforcement: 'mandatory'`) are inlined under `## Required instructions for your model (<model>)` as `### <slug>@r<revision>` blocks.
- **Overflow:** Any mandatory guide whose body does not fit in the remaining budget is never truncated. The service appends `'MODEL_GUIDANCE_OVERFLOW'` to `warnings` and emits `REQUIRED before starting: call projects_read resource guidance {"slug":"...","revision":...,"projectId":"..."}`.
- **Non-mandatory guides:** Delivered as compact summary cards with rules and a `projects_read resource guidance ...` retrieval instruction.
- **Exposure ledger:** Records delivered revision IDs (whether inlined or compact) without claiming the agent read the full text.

## Verification

Running `pnpm --filter @876/projects-hosted-app verify --api` runs the guidance contract suite from the pinned Community source against the composed Projects Cloud API build, verifying model identity resolution, published revision reads, and mandatory delivery in Brief Context.

{% used-by targets=["how-to:CLOUD/server-guidance-authoring-and-preview", "architecture:PROJ/agent-guidance-and-card-delivery"] %}
- Console Server Guidance pages and server actions (`apps/console/src/app/(app)/apps/[slug]/guidance/`).
- Projects Brief Context assembly (`apps/api/src/modules/delivery/delivery.context-service.ts`).
{% /used-by %}

{% source path="apps/console/src/lib/clients/projects/guidance.ts" symbol="createGuidanceAdmin" role="enforcer" /%}
{% source path="packages/projects-hosted/src/guidance-admin.ts" symbol="createGuidanceAdminClient" role="owner" /%}
{% source path="apps/api/src/modules/guidance/guidance.service.ts" symbol="modelGuidanceForExecution" role="owner" /%}
{% source path="apps/api/src/modules/guidance/guidance.repository.ts" symbol="release" role="owner" /%}
{% source path="apps/api/src/modules/guidance/guidance.controller.ts" symbol="version" role="owner" /%}
{% source path="apps/api/src/configuration/guidance.ts" symbol="modelGuidanceInlineBudget" role="owner" /%}
{% source path="apps/api/src/modules/delivery/delivery.context-service.ts" symbol="formatModelGuidance" role="enforcer" /%}
{% decision id="D1" plan="remote-model-guidance" status="accepted" summary="Brief Context delivers stable channel only; canary never alters production runs" /%}
{% decision id="D5" plan="remote-model-guidance" status="accepted" summary="Normalize model developer keys to lowercase on save" /%}

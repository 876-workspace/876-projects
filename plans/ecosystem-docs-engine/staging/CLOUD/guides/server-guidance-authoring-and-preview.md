---
title: Author and publish Server Guidance in Console
summary: Create, target, preview, and release remote model instructions and server guidance for AI agents in 876 Console.
layer: guides
kind: how-to
sources:
  - apps/console/src/app/(app)/apps/[slug]/guidance/page.tsx
  - apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts
  - apps/console/src/lib/clients/projects/guidance.ts
  - packages/projects-hosted/src/guidance-admin.ts
  - apps/api/src/modules/guidance/guidance.service.ts
replaces:
  - /root/projects/876/docs/console-server-guidance.md
---

# Author and publish Server Guidance in Console

Server Guidance lets operators manage centralized, remotely editable instructions for AI agents across supported harnesses from **Projects > Server Guidance** in 876 Console.

## Before you begin

Confirm your operator account holds the required Server Guidance permissions. Both Console and the Projects API enforce each permission independently:

| Permission | What it allows | Console surface |
| --- | --- | --- |
| `guidance.read` | List guidance artifacts, inspect revision history, view published revision bodies, and run multi-model previews | List page, detail view, preview panel |
| `guidance.draft` | Create new guidance artifacts and save draft revisions | New guidance dialog, revision editor |
| `guidance.publish` | Publish to canary, promote canary to stable, roll back stable to a prior revision, and retire artifacts | Release actions toolbar |

Operators without `guidance.draft` see the revision editor in read-only mode with inputs disabled. Release action buttons are hidden for operators without `guidance.publish`.

{% callout type="note" title="Projects Cloud only for model guides" %}
Model-targeted guidance is a Projects Cloud capability. Self-hosted Community instances reject model-guide authoring as an unavailable capability and return no model guides at runtime.
{% /callout %}

## Steps

{% steps variant="numbered" %}
{% step title="Create or open a guidance artifact" scope="dashboard" expanded=true %}
Open **Projects > Server Guidance** in 876 Console. Select an existing artifact to edit, or create a new artifact with a unique slug, name, description, and kind (choose `model-guide` for model-targeted instructions).
{% /step %}

{% step title="Set applicability and model selectors" scope="dashboard" expanded=true %}
For `model-guide` artifacts, choose at least one target before saving. Selectors use **match-any** semantics — an agent execution matches if it satisfies any listed selector:

- **Model developers:** Catalog developer keys such as `google` or `anthropic` (automatically normalized to lowercase on save).
- **Model families:** Family keys with an optional trailing `*` wildcard, such as `gemini-*` or `claude-3-5-sonnet`.
- **Models:** Exact catalog model keys, such as `gemini-2.5-flash`.

Use catalog checkboxes to pick active developers, families, and models, or add an unreleased or custom model key manually. Non-blocking status pills warn when a manual key is uncatalogued or retired.
{% /step %}

{% step title="Save a draft revision" scope="dashboard" expanded=true %}
Write the Markdown instructions, set enforcement (`mandatory` or `recommended`), and save the draft. Saving a draft never changes live agent executions. If another operator saves a newer revision while your editor is open, Console detects the stale base revision and asks you to reload before saving.
{% /step %}

{% step title="Publish to canary and run multi-model preview" scope="dashboard" expanded=true %}
Choose **Publish canary** to assign the revision to the canary pointer. Canary revisions never alter production Brief Context for live workers.

Open the **Preview** panel and select up to 8 models (catalog or manual keys) on the `canary` channel:

- Inspect the **Comparison Matrix** showing which artifacts match each model and at which selector level.
- Review **Delivery Order** — matching model guides resolve broad-to-specific (`developer`, then `family`, then `model`, then alphabetically by slug). Each slug appears once at its most specific matching level.
- Check **Overlap Badges** for artifacts matching at more than one level. Reconcile any semantic contradictions manually, because ordering does not merge conflicting prose.
- Open **View full published instructions** to inspect the exact Markdown body delivered for any published revision.
{% /step %}

{% step title="Promote to stable, roll back, or retire" scope="dashboard" expanded=true %}
Once preview matches expectations, choose **Promote stable** to make the current canary revision active (only the revision that is currently on canary can be promoted) for live agent executions.

- To undo a release, choose **Roll back** and select any prior released revision.
- To stop delivering an artifact across both canary and stable channels, choose **Retire**. Protected artifacts cannot be retired.
{% /step %}
{% /steps %}

## What happens next

Every non-no-op release action (publishing canary, promoting to stable, rolling back, or retiring) increments the organization's monotonic guidance version immediately. Live agents pick up stable channel changes at their next Brief Context boundary, and daemons polling the version check detect updates within its 5-second cache window.

Mandatory model guides are inlined into Brief Context up to the inline character budget (default 6,000 characters). When mandatory guides exceed that budget, the body is never truncated; Brief Context emits an explicit retrieval command and a `MODEL_GUIDANCE_OVERFLOW` warning. Non-mandatory guides appear as compact summaries with retrieval instructions.

## When something goes wrong

| Problem | Cause | Fix |
| --- | --- | --- |
| Editor is disabled and save is unavailable | Your operator account lacks `guidance.draft` | Request `guidance.draft` on your Console role before editing |
| Save fails with a revision conflict | Another operator created a newer revision after you opened the editor | Reload the artifact to inspect the latest revision, then re-apply your draft |
| Preview reports an API compatibility error | The connected Projects Cloud API revision omitted model identity fields from resolve responses | Deploy a compatible Projects Cloud API build before previewing model guides |
| Creating or drafting a `model-guide` fails with capability unavailable | The target environment is running Projects Community with model guidance disabled | Author model guides against a Projects Cloud environment |
| Retire is refused | The artifact is marked protected | Leave it published; publish a new revision to change what it delivers |
| Canary changes do not appear in a worker Brief Context | Brief Context always delivers the `stable` channel | Verify in Console Preview on `canary`, then promote the revision to `stable` |

## See also

- Server Guidance delivery and authentication internals (for short-lived operator service tokens, inline budget configuration, and contract verification).

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/guidance" %}
Console server actions in `apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts` re-check `projects/guidance.*` permissions via `createGuidanceAdmin` (`apps/console/src/lib/clients/projects/guidance.ts`) and call the narrow operator client in `packages/projects-hosted/src/guidance-admin.ts`. Projects API enforces `modelGuidance` capability gating in `apps/api/src/modules/guidance/guidance.service.ts` and formats Brief Context inline delivery in `apps/api/src/modules/delivery/delivery.context-service.ts`.

{% source path="apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts" symbol="saveDraftAction" role="caller" /%}
{% source path="apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts" symbol="previewAction" role="caller" /%}
{% source path="apps/console/src/lib/clients/projects/guidance.ts" symbol="createGuidanceAdmin" role="enforcer" /%}
{% source path="packages/projects-hosted/src/guidance-admin.ts" symbol="createGuidanceAdminClient" role="owner" /%}
{% source path="apps/api/src/modules/guidance/guidance.service.ts" symbol="modelGuidanceForExecution" role="owner" /%}
{% /under-the-hood %}

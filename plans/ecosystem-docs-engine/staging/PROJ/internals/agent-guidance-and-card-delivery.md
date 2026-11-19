---
title: Agent guidance architecture and contextual card delivery
summary: Seeded guidance, dual-key operator authorization, monotonic versions, guidanceSources extension seam, contextual card claims, and model-guide delivery rules.
layer: internals
kind: architecture
sources:
  - sdk/src/guidance/agent-instructions.ts
  - sdk/src/guidance/seed.ts
  - sdk/src/guidance/resolver.ts
  - sdk/src/guidance/cards.ts
  - apps/api/src/modules/guidance/guidance.service.ts
  - apps/api/src/modules/guidance/guidance.controller.ts
  - apps/api/src/extensions/guidance-sources.ts
  - mcp/src/card-delivery.ts
replaces:
  - /root/projects/876-projects/docs/architecture/projects-guidance.md
  - /root/projects/876-projects/docs/projects/guidance-card-delivery.md
---

# Agent guidance architecture and contextual card delivery

876 Projects stores agent instructions as versioned, scope-layered guidance artifacts so operational rules, troubleshooting cards, contextual nudges, and Cloud model guides can be updated without redeploying the MCP server.

## Seeded defaults, versions, and dual-key authorization

- **Seeded artifacts:** `sdk/src/guidance/agent-instructions.ts` defines `MCP_INSTRUCTIONS` (identical for every caller) and fallback defaults. `sdk/src/guidance/seed.ts` seeds `projects-core` (`MCP_CHARTER`), `projects/agent-defaults` (`core`), `projects/worker-defaults` (`rule`), `projects/orchestrator-defaults` (`rule`), Progressive Docs guides, workflow guides, and contextual cards under `projects/cards/`.
- **Monotonic versions:** Every release action (`publish-canary`, `promote-stable`, `rollback`, `retire`) and seed update transactionally increments `GuidanceVersion` on `system` or `organization:<id>`. Clients poll `GET /v1/organizations/:organizationId/guidance/version?channel=stable|canary` (`Cache-Control: private, max-age=5`) or inspect `version` on `POST .../guidance/resolve`.
- **Dual-key admin authorization:**
  - `guidance.read` authorizes admin reads (`projects.platform.manage` remains accepted for reads during transition).
  - `guidance.draft` authorizes artifact creation and draft edits; `guidance.publish` authorizes release actions.
  - Writes require **both** the calling service scope and a verified human operator inside the signed service-token claim holding the same `guidance.*` permission (`projects.platform.manage` alone cannot write). Unverified request headers are ignored.
  - Every release writes `serviceAppId`, `operatorId`, and `operatorName` to `GuidanceAudit`. Releasing an already-live revision with matching `expectedRevisionId` is an idempotent no-op; any other stale `expectedRevisionId` fails with a conflict.
- **Resolver and extension seam:** `sdk/src/guidance/resolver.ts` filters `troubleshooting` artifacts by `applicability.tools` and `applicability.errorCodes` and merges external entries from `apps/api/src/extensions/guidance-sources.ts`, stamping each entry's `source` and capping external enforcement at `recommended`.

## Contextual card delivery (`mcp/src/card-delivery.ts`)

Contextual cards live under `projects/cards/` and ship through the normal canary/stable release pipeline. Delivery claims are persisted separately from resolution exposures because resolving a revision does not prove a tool result carried it; claims use a conflict-safe insert keyed by `(sessionId, cardDigest)` so exactly one concurrent caller wins.

`triggerFor` (`mcp/src/card-delivery.ts`) invokes `POST /guidance/cards/deliver` (with a 2,000 ms timeout) on five successful MCP operations:

| MCP operation | Trigger key | Selection behavior |
| --- | --- | --- |
| `issue.create` | `issue-created` | Tracks ungrouped issues (`!goalId && !parentIssue`) in `guidance_session_issues`; offers the **Planning** card once 2+ ungrouped issues are created in the session, or **Where work goes** otherwise |
| `issue_comment.create` | `issue-commented` | Delivers contextual comment/work-placement card when eligible |
| `session.start` (`role === 'orchestrator'`) | `session-started-orchestrator` | Offers the **Delegation** card for orchestrator sessions |
| `session.end` | `session-ended` | Offers the **Finish** card, skipped when the Execution already has a report |
| `delegate.start` | `delegation-started` | Triggers delegation contextual guidance when applicable |

Cards resolve by harness and role, filter against the organization's enabled `agents.feature.*` preferences, claim once per `(sessionId, digest)`, and append one `guidance` field plus one text line to the tool result.

## Remote model-specific guidance (`model-guide`, Cloud-only)

Model-specific guidance is gated behind the Cloud-only `modelGuidance` capability (`apps/api/src/modules/guidance/guidance.service.ts`):

- **Developer vs gateway:** Targets the canonical model developer (`google`, `anthropic`, `openai`) resolved from the AI catalog rather than the transport gateway (`openrouter`, `azure`), so `openrouter/anthropic/claude-3-7-sonnet` resolves to developer `anthropic`.
- **Match-any selectors:** Evaluates `modelDevelopers` (lowercased), `modelFamilies` (supporting trailing `*` wildcard), and exact `models`, further filtered by `role`, `harnessKey`, `workIntent`, and project scope.
- **Broad-to-specific ordering and dedupe:** Sorts `developer` → `family` → `model` → alphabetical `slug`, deduplicating by `slug` at its most specific match while preserving all matched tiers in `matchedBy`.
- **Inline budget and overflow:** Mandatory guides inline under `## Required instructions for your model (<modelId>)` up to `MODEL_GUIDANCE_INLINE_CHARS` (default `6000`). Oversized mandatory guides are never truncated — Brief Context records `MODEL_GUIDANCE_OVERFLOW` and emits an explicit revision-pinned `projects_read resource guidance` retrieval directive. Non-mandatory guides render compactly under `## Guidance for your model (<modelId>)`.
- **Status codes (`modelGuidanceForExecution`):** `delivered`, `none`, `unresolved` (surfaces one-line notice), `failed` (surfaces one-line notice), and `disabled` (silent in Community edition).
- **Channel and audit invariants:** Production `projects_context` resolves `stable` only (D1); there is no mid-turn injection; idempotent `GuidanceExposure` rows record every emitted revision for concrete `executionId`s. Model instructions provide workflow conventions rather than provider-level system guardrails.

{% used-by targets=["how-to:PROJ/agent-sessions-and-mcp", "how-to:CLOUD/server-guidance-authoring-and-preview"] %}
- Guidance API (`apps/api/src/modules/guidance/guidance.routes.ts`).
- MCP card delivery (`mcp/src/card-delivery.ts`) and Brief Context assembly (`apps/api/src/modules/delivery/delivery.context-service.ts`).
{% /used-by %}

{% source path="sdk/src/guidance/agent-instructions.ts" symbol="MCP_INSTRUCTIONS" role="owner" /%}
{% source path="sdk/src/guidance/seed.ts" role="owner" /%}
{% source path="sdk/src/guidance/resolver.ts" role="owner" /%}
{% source path="apps/api/src/modules/guidance/guidance.service.ts" symbol="modelGuidanceForExecution" role="owner" /%}
{% source path="apps/api/src/extensions/guidance-sources.ts" role="enforcer" /%}
{% source path="mcp/src/card-delivery.ts" symbol="triggerFor" role="owner" /%}
{% decision id="D1" plan="remote-model-guidance" status="accepted" summary="Production Brief Context delivers stable channel only" /%}

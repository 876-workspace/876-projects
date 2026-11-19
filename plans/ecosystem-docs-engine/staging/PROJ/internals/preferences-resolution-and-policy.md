---
title: Preference resolution, enforcement, and planning records
summary: Catalog structure, scope precedence, optimistic revision conflicts, delegation policy hooks, and usage ledger semantics.
layer: internals
kind: architecture
sources:
  - sdk/src/preferences/catalog.ts
  - sdk/src/preferences/resolver.ts
  - sdk/src/preferences/profiles.ts
  - apps/api/src/modules/preferences/preferences.service.ts
  - apps/api/src/extensions/preference-definitions.ts
  - apps/api/prisma/schema/preference.prisma
replaces:
  - /root/projects/876-projects/docs/architecture/projects-preferences.md
---

# Preference resolution, enforcement, and planning records

`sdk/src/preferences/catalog.ts` (`PREFERENCE_CATALOG`) is the single source of truth for Community preferences. Hosted distributions may append definitions via `apiExtensions.preferenceDefinitions`, merged at boot by `allPreferenceDefinitions` (`apps/api/src/extensions/preference-definitions.ts`), which throws on any key collision.

## Scope resolution and concurrency

`sdk/src/preferences/resolver.ts` computes the effective value for every key in `PREFERENCE_CATALOG`:

1. Evaluates scopes in order: `user` → `project` → `team` → `organization` → catalog `default`.
2. Applies locks from broadest scope downward (`edition` source may add entitlement locks only). A broader lock overrides any narrower value.
3. Persists `PreferenceValue` rows with integer `revision`. Every write sends `expectedRevision`; stale writes fail with `409 projects/preference-revision-conflict` and every change is audited.
4. Successful writes increment the organization's monotonic guidance version so MCP sessions emit a "Preferences updated" notice.

## Key enforced preferences

| Key | Scopes | Default | Enforcement surface |
| --- | --- | --- | --- |
| `docs.depth` | org, team, project | `standard` | `docs.check`, `docs.write`, `docs.gaps` (`basic \| standard \| extensive`) |
| `docs.gate` | org, team, project | `off` | Run completion gate (`off \| contracts \| all`) |
| `docs.approval` | org, team, project | `off` | Holds agent-written pages in Maintain until `docs.maintain` approves |
| `planning.completenessCheck` | org, team, project | `off` | `plan.create`, `brief.create`, `plan.import` (`off \| warn \| block`) |
| `planning.repoStorage` | org, team, project | `during-work` | Governs whether agents may store `plans/<slug>/` in git (`during-work \| permanent \| ask \| never`) |
| `delegation.models.allowed` / `denied` | org, team, project | `[]` | `delegate.start` and daemon profile selection; observed native violations emit `policy.model-denied` notice without blocking launch |
| `delegation.briefSizeLimits` | org, team, project | per-family map | Limits maximum Brief size (`small \| medium \| large`) per model family |
| `delegation.maxDepth` / `maxConcurrentWorkers` / `autoFallback` | org, team, project | `2` / `20` / `"once"` | Enforced at `delegate.start` and daemon admission (`autoFallback` is an enum string, not a boolean) |
| `usage.tracking` / `usage.caution` | org, project, user | `"on"` / `"normal"` | Daemon Codex/Claude history collection (on exit + every 10 min) and preflight caution mode |
| `usage.budget` | org, team, project | `null` | Budget threshold warnings on Execution usage rollups |
| `agents.feature.*` (`codex-goals`, `claude-workflow`, `claude-cloud-review`) | org, team, project (+ `.personal` at `user`) | `"allow"` (`codex-goals`), `"disable"` (Claude features), `"inherit"` (`.personal`) | Suppresses disabled feature trigger words in generated prompts; Codex goal line verified from `codexGoalState` |

## Planning interchange, Decisions, and usage rollups

- **Planning folder import/export:** `eight76 plans import <folder>` and MCP `plan.import` embed the project ID in source refs for per-project idempotency, surface conflicts instead of clobbering, stage reports whose Execution is unknown, and parse `## Orchestrator review` blocks into imported `ExecutionReview` rows. `eight76 plans export` reconstructs the folder without deleting files.
- **Brief context snapshots:** Running Briefs retain the preference snapshot captured when written or last edited before execution began (D13), while security and budget revocations apply immediately. `projects_context` deterministically assembles size rules, parent sections (`parentBriefId`, `parentSections`), shared rules, pinned Decision revisions, prior-phase notes, and the settings line with zero paid LLM calls.
- **Usage ledger:** `UsageObservation` deduplicates on `(tenant, source, sourceEventId)` and rolls up into `ExecutionUsage` using Decimal arithmetic against time-versioned route prices; cost stays `null` if any observation is unpriced.
- **Review columns:** `ExecutionReview.escaped` excludes escaped-defect rows from effective verdicts; `ReviewFinding.machineKey` (unique per review) deduplicates machine scans; `ReviewFinding.position` orders API labels (`F01`, `F02`); `updatedByUserId`/`updatedByExecutionId` attribute updates.

{% used-by targets=["feature:PROJ/preferences-and-planning-records", "architecture:PROJ/plan-workspace"] %}
- Preferences API (`apps/api/src/modules/preferences/preferences.routes.ts`) and MCP `projects_read resource preference`.
- Delegation (`delegate.start`), Progressive Docs gates, and agent daemon preflight.
{% /used-by %}

{% source path="sdk/src/preferences/catalog.ts" symbol="PREFERENCE_CATALOG" role="owner" /%}
{% source path="sdk/src/preferences/resolver.ts" role="enforcer" /%}
{% source path="sdk/src/preferences/profiles.ts" symbol="PREFERENCE_PROFILES" role="owner" /%}
{% source path="apps/api/src/modules/preferences/preferences.service.ts" role="owner" /%}
{% source path="apps/api/src/extensions/preference-definitions.ts" symbol="allPreferenceDefinitions" role="enforcer" /%}
{% decision id="D02" plan="preferences-and-planning-records" status="accepted" summary="Advisory vs enforced preference categories with broader-scope lock precedence" /%}
{% decision id="D13" plan="preferences-and-planning-records" status="accepted" summary="Briefs keep their pre-start preference snapshot except immediate security and budget revocations" /%}

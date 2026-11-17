# Projects preferences and planning records

Status: implemented on `feature/preferences-and-planning-records`. The decisions behind it are D01 to D20 in
`plans/preferences-and-planning-records/decisions/`. The edition split is in
[editions-feature-map.md](editions-feature-map.md).

## What a preference is

A **choice** is a typed preference (`PreferenceValue`). **Wording** is guidance (kind `preference`, `template`,
`harness-guide`, `model-guide`). There is no third store (D01). Definitions live in code
(`sdk/src/preferences/catalog.ts`); extensions add definitions through the `preferenceDefinitions` slot and cannot
redefine a Community key.

Resolution order: user, project, team, organization, then the default. Broader locks win. The `edition` source can only
add locks (entitlements). Two kinds of key exist (D02):

- **Advisory** keys (writing style, detail levels, phase numbering, repository folder) sit below the user's and the
  repository's own instructions. They fill gaps.
- **Enforced** keys (`delegation.models.allowed|denied`, `delegation.briefSizeLimits`, `delegation.maxDepth`,
  `delegation.maxConcurrentWorkers`, `delegation.autoFallback`, `planning.repoStorage`, `usage.tracking`,
  `usage.budget`, the `agents.features.*` policies) are checked where 876 acts and never bypassed by a narrower
  value. Writes carry `expectedRevision` and are audited.

Profiles (`Standard`, `Detailed engineering`, `Minimal reporting`) are applied once when an organization is created.
Later default changes never reset overrides.

## How agents receive them (D03)

- At startup `projects_context` returns one compact "Project settings" line.
- At an operation boundary the result of `projects_write resource brief action create`/`projects_write resource brief action update`, `projects_context`, `projects_write resource plan action create`,
  the `execution.report` workflow and `delegate.start` carries the contract for that artifact.
- `projects_read resource preference` returns the full profile for inspection.
- A preference write advances the organization's guidance version, so MCP sessions announce "Preferences updated".
- Running Briefs keep the snapshot taken when the Brief was written or last edited before work started (D13).
  Security and budget revocations apply immediately.

## Planning records

Records in 876 are authoritative. The `plans/<slug>/` folder (D05) is an authorized fallback and interchange format:
`plan.md`, `briefs/`, `reports/`, `decisions/`, optional `research/`, `guidance/`, `verification/`.
`eight76 plans import <folder>` and the the `plan.import` workflow tool are idempotent per project (source refs embed the project
id), report conflicts instead of overwriting, stage reports whose Execution is unknown, and turn
`## Orchestrator review` sections into imported reviews. `eight76 plans export` writes the folder back. Nothing is
deleted.

Decisions are entities with plan-scoped numbers, revisions and typed references (D06). Superseding one marks linked
docs stale and the `docs.check` workflow reports pages that cite a changed decision (D14).

Briefs have a size (small, medium, large). Chunks are child Briefs (`parentBriefId`, `parentSections`). The
`delegation.briefSizeLimits` preference decides which model families take which size (D07). `projects_context`
assembles the size rule, parent sections, shared rules, binding Decisions at their pinned revision, notes from
earlier phases and the settings line, deterministically and without a paid call.

## Delegation policy

`delegate.start` refuses an explicit target that breaks the model allow/deny list or the Brief size limit, and enforces
depth and concurrency. The daemon applies the same rules when it picks a profile. An observed native launch that
breaks policy is recorded as a `policy.model-denied` notice; it never blocks a launch (principle 4). Costly features
(`agents.features.*`) are off by default, except `codex:goals`, and generated text never contains a disabled
feature's trigger word. The Codex goal line is verified from the session record (`codexGoalState`), not assumed.

## Usage ledger (D11)

`UsageObservation` rows (source, source event id, quality, tokens, reported cost) are deduped on
`(tenant, source, sourceEventId)` and rolled up into `ExecutionUsage`. Cost is calculated with Decimal arithmetic from
the time-versioned route price and is null while any observation is unpriced. The daemon reads Codex and Claude Code
history at exit and every 10 minutes, honouring `usage.tracking` at user scope. `eight76 usage` and the budget
warnings label estimates as estimates; Billing owns real charges.

## Reviews, findings and corrections (D19, D20)

Review storage keeps flags and keys in columns: `ExecutionReview.escaped` marks escaped-defect reviews (the effective verdict ignores them), `ReviewFinding.machineKey` (unique per review) dedupes machine scans with one lookup, `ReviewFinding.position` orders findings and the API returns the `label`, and `updatedByUserId` / `updatedByExecutionId` record who changed a finding. Execution change records store `headRevision` only when a producer supplies it; none does yet.

See [execution-reviews.md](execution-reviews.md) and [execution-reviews-cloud-handoff.md](execution-reviews-cloud-handoff.md).

## Editions

Everything above is shared except model-specific guidance (`model-guide`), which needs the Cloud-only
`modelGuidance` runtime capability (D15). The Codex goal block is harness guidance and is shared.

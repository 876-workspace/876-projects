# Feature review: making the releases and shared-rules plan genuinely useful

**Reviewer:** Gemini (product and planning review)
**Scope reviewed:** `plans/releases-and-shared-rules/plan.md`, `decisions/D01–D18`, `briefs/*`, `guidance/*`, `docs/architecture/editions-feature-map.md`, `docs/projects/domain-model.md`, `docs/projects/modern-work-vocabulary/terminology.md`, `docs/projects/software-vocabulary.md`, `docs/architecture/projects-preferences.md`, `docs/architecture/projects-guidance.md`, `docs/architecture/projects-progressive-documentation.md`, `docs/projects/linear-compatibility/*`, and folder names under `src/features/` and `apps/api/src/modules/`.

## Product assessment in brief

The current plan builds the right foundation: four core release records (`ReleaseUnit`, `Release`, `ChangeEntry`, `Deployment`), derived compatibility/lag/drift views, strict v0 discipline (`0.x.y` packages, `0` formats, `/v1/` routes preserved), Changesets for capture, and `guidance sync`/`check` for shared rules.

Right now, however, the plan stops at **bookkeeping**. What makes teams and AI agents pick 876 Projects over Linear, GitHub Releases, Jira versions, and LaunchDarkly-style release dashboards is closing the operational loops around that core data without adding clutter or forcing workflows:

1. **Before release:** turning scattered signals (`Verification`, `ReviewFinding`, `docs_gaps`, `standards-checks`, feature flags, transitive breaking impact) into one derived readiness answer.
2. **At note-writing time:** catching missing changesets when an agent finishes a Run, enforcing claim accuracy against real diffs and deployments, and turning approved notes into "What's new" feeds and stakeholder updates.
3. **After deploy:** one-command immutable rollback, automated smoke-check `Verification`, escaped-defect attribution, and clear answers to "what did customers receive this month?"
4. **Across SDKs and shared rules:** automating D10's deduplicated adoption Issues, tracking live `0.x.y` client adoption, letting engineers upstream local rule edits with diffs instead of losing them, and making the monorepo split measurable.

Every idea below keeps Projects as a **surface** (no CI runner, registry, host, or flag engine), defaults gates **off**, reuses existing records, stays strictly v0, shares implementation between Community and Cloud where possible, and treats AI agents as first-class callers.

---

## Part 1: Ideas

### Release planning and decision-making

### I1. Release Readiness Checklist (derived, configurable gates)
- Problem: Release owners and agents must inspect PRs, `Verification` records, open `ReviewFinding`s, `docs_gaps`, and `standards-checks` separately before knowing if a candidate is safe to publish.
- What it does: Adds a derived `readiness` summary to `GET /release-units/:unitId/status`, `GET /releases/:releaseId`, the Release detail header, and `release_status` / `release_get` MCP tool outputs, plus `eight76 release status --check`. Evaluates existing signals: unreleased entry count, open vs completed linked Issues, candidate-commit `Verification` pass/fail, open `ReviewFinding`s, `docs_gaps` on changed paths, standards check cleanliness, and pending note approvals. An organization preference `releases.readinessChecks` (all checks advisory/off by default) lets an org pick which items block `released` transition.
- Builds on: `Release`, `Verification`, `ReviewFinding`, `docs_gaps`, `standards-checks`, `Preferences`, `release_status`, `release_get`.
- New things needed: `releases.readinessChecks` preference in `sdk/src/preferences/catalog.ts`; derived evaluator in `releases.service.ts`.
- Edition: both
- Size: M
- Clutter risk: medium, and how to keep it low — render a single compact status pill (`Ready` / `2 advisories` / `1 blocker`) in the Release header that expands inline only on click.
- Open source to leverage: none
- Plan fit: extends 06a, 06c, 08

### I2. Coordinated Release Train & Cut-Window Board (using Goals)
- Problem: During a breaking service change (D11) or multi-unit launch grouped under a `Goal`, teams have no single view showing producer-before-consumer deployment order or which units are lagging.
- What it does: Adds a "Release train" tab on `Goal` detail (rendered only when the Goal links `Release`s) and `--goal <goal>` filtering with topological ordering (`uses`/`consumes` producer first) to `release_status`, `goal_get`, and `eight76 release status --goal <goal>`. Shows each unit's stage (`pending → candidate → released → staging → production`) in required rollout order and flags out-of-order deploy attempts as advisories.
- Builds on: `Goal`, `SoftwareRelation` (`uses`/`consumes`), `Release`, `Deployment`, `release_prepare --goal`.
- New things needed: `GET /goals/:goalId/release-train` derived endpoint; topological sort helper in `releases.service.ts`.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — hide the tab completely on Goals that do not link any `Release`.
- Open source to leverage: none
- Plan fit: extends 06a, 08 (operationalizes D11)

### I3. Scheduled Release Train Cadence & Auto-Draft
- Problem: `ReleaseUnit.releasePolicy` already distinguishes `manual | train`, but nothing turns `train` into an actual recurring cadence or prepares a release candidate when a train window opens.
- What it does: Adds optional train schedule metadata (cron expression, minimum pending entries, quiet days) on `ReleaseUnit` so the existing automation/scheduler emits a `Notification` and creates a `draft` `Release` (or assigns a release Issue) when pending `ChangeEntry` rows exist. Exposes `nextTrainAt` in `release_units_list`, `release_status`, and the Project → Releases unit header so agents know when the next cut window opens. Never auto-publishes or auto-deploys.
- Builds on: `ReleaseUnit.releasePolicy`, `AutomationRule`, `Notification` (`filterEnabledRecipients`), `Release` (`draft`).
- New things needed: Optional `trainConfig` JSON on `ReleaseUnit`; scheduled evaluator in `apps/api/src/modules/automation`.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — show train countdown badge only when `releasePolicy === 'train'`.
- Open source to leverage: `cron-parser` (MIT) for computing next scheduled cut timestamps.
- Plan fit: extends 06a, 08

### I4. Cut From Earlier Commit & Hotfix Cherry-Pick Drift Check
- Problem: D04 explicitly permits cutting a release behind `main` `HEAD` or branching `release/<unit>-0.x` for a hotfix, whereas Phase 07's CLI checks `HEAD` on `main` or `release/*` and does not track un-ported hotfix commits.
- What it does: Adds `--commit <sha>` to `eight76 release prepare <unit>` and `eight76 release hotfix <unit> --from <tag>` (branches `release/<unit>-<0.x>`, prepares a patch release, and checks `git cherry` against `main`). On Release detail and `release_get`, displays "Cut N commits behind main" or "Hotfix commit not yet on main" so hotfixes are never accidentally dropped in the next release from `main`.
- Builds on: `Release.commitSha`, `Release.tag`, `CodePullRequest`, `ChangeEntry.commitSha`, `cli/src/release.ts`.
- New things needed: `--commit` and `hotfix` subcommand in `cli/src/release.ts`; optional `baseTag` / derived cherry-pick status on `Release`.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — display the badge only when `commitSha` is not on `main` or sits behind `main`.
- Open source to leverage: none (native `git rev-list` and `git cherry`)
- Plan fit: extends 07, 08

### I5. Pre-Release Go/No-Go Decision & Risk Waiver Link
- Problem: `Release.approvedByUserId` records who clicked Approve, but risky releases (`0.1.0` launch, breaking `0.x.0`, or waived test failures) leave no durable record of *why* the risk was accepted.
- What it does: Allows linking an existing `Decision` (or writing a brief risk-waiver note citing a `Verification` or `ReviewFinding`) during `candidate → released` approval in the UI dialog, `release_update`, and `eight76 release publish --decision <id>`. Feeds accepted risks into `release_notes_context` ("Known issues" / "Why") and lets `decision_impact_get` show which Releases acted on a Decision.
- Builds on: `Decision`, `DecisionReference`, `Release`, `Verification`, `ReviewFinding`, `release_notes_context`.
- New things needed: `release` target type in `DecisionReference`; optional `waiverNote` on release approval event.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — lives as an optional field inside the Publish/Approve dialog and a link under Release → Activity.
- Open source to leverage: none
- Plan fit: extends 06a, 10

### I6. Feature Flag Cross-Links (Dark-Launch Visibility)
- Problem: D04 notes that Core owns feature flags and Projects links them, yet `ChangeEntry` and `Release` currently have no link to gating flags, making it easy for notes or teams to announce dark-launched work as live.
- What it does: Parses optional `Flags: <flag-key>` trailers from PRs or changeset frontmatter into `ChangeEntry.featureFlags`, displays a "Behind flag" badge on Release detail and `release_notes_context`, and warns AI note drafters not to write "available to all users" unless the flag is active. In Cloud, reads current flag rollout state read-only from Core's catalog via a provider adapter; in Community, accepts an optional external status hook or displays the linked key.
- Builds on: `ChangeEntry`, `Release`, `release_notes_context`, `guidance/release-notes.md`, Core flag catalog (Cloud).
- New things needed: Optional `featureFlags` JSON array on `ChangeEntry`; read-only flag-status seam (Cloud implemented via Core capability).
- Edition: both (link metadata); Cloud (live Core flag state)
- Size: M
- Clutter risk: low, and how to keep it low — badge renders only on `ChangeEntry` rows that declare a flag key.
- Open source to leverage: OpenFeature naming conventions (Apache-2.0) for vendor-neutral flag key metadata.
- Plan fit: extends 06a, 10, 16

---

### Release notes, changelogs, "What's new" in the product, store text, translations, audiences

### I7. Changeset Summary Linter ("No Issue Keys or Jargon")
- Problem: Engineers and agents frequently merge PRs with vague changesets (`fix bug`, `INV-42 update`, `apps/billing/foo.ts tweak`), forcing manual rewrites when `release prepare` runs.
- What it does: Runs deterministic lint rules during `ChangeEntry` creation (`POST /change-entries`) and `eight76 release status` / `prepare` to flag summaries containing internal Issue keys, file paths, or low-signal boilerplate, and prompts for an explicit `userVisible` marker. Controlled by preference `releases.notes.lintMode` (`off | warn | block`, default `warn`), returning structured suggestions to agents.
- Builds on: `ChangeEntry`, `cli/src/changesets.ts`, `guidance/rule-releases.md`, `Preferences`.
- New things needed: `releases.notes.lintMode` preference; shared linter helper in `sdk` or `apps/api/src/modules/releases`.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — surfaces inline at changeset/prepare time with zero extra UI screens.
- Open source to leverage: none
- Plan fit: extends 06a, 07, 10

### I8. Diff-Verified Claim Guard on `release_notes_update`
- Problem: `guidance/release-notes.md` forbids AI agents from claiming work is "live/shipped" before a production `Deployment`, inventing improvements with no `ChangeEntry`, or leaking Issue keys/paths into public notes, yet `PATCH /notes` only checks store character counts and generic text today.
- What it does: Adds deterministic validation inside `PATCH /releases/:releaseId/notes` and `release_notes_update`: detects "shipped/live now" phrasing when zero succeeded production `Deployment`s exist, Project Issue key patterns (`[A-Z]{2,}-\d+`) or file paths in `public`/`upgrade`/`store` views, and bullet count mismatches against `ChangeEntry`s. Returns `warnings[]` (or refuses with a specific fix hint if org enables strict guard).
- Builds on: `release_notes_update`, `Deployment`, `ChangeEntry`, `guidance/release-notes.md`.
- New things needed: Deterministic validator in `apps/api/src/modules/releases/release-notes-validator.ts`; `warnings` field in API/MCP response and inline editor alert.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — displays only as inline validation chips beneath the active note editor tab.
- Open source to leverage: none
- Plan fit: extends 10

### I9. Multi-Locale Translation Staleness Tracking
- Problem: When `releases.notes.locales` configures multiple languages (`["en", "es", "fr"]`) and an editor revises the primary locale text just before approval, secondary translations silently become stale.
- What it does: Stores `sourceHash` (digest of the primary locale body when a translation was saved) per locale inside `Release.notes`, surfaces an "Out of date" badge on stale locale tabs on Release detail, and adds `staleLocalesOnly: true` to `release_notes_context` so an agent only re-translates changed locales via `release_notes_update`.
- Builds on: `Release.notes`, `releases.notes.locales`, `release_notes_context`, `release_notes_update`.
- New things needed: `sourceHash` metadata key inside `Release.notes` JSON; stale-locale filter on `GET /releases/:releaseId/notes-context`.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — hidden entirely when `releases.notes.locales` has a single locale.
- Open source to leverage: none
- Plan fit: extends 10

### I10. In-Product "What's New" Feed & Cloud Labs Bridge
- Problem: Approved `public` release notes stay inside 876 Projects unless Invoice, Console, and Projects itself copy them manually into an in-app "What's new" menu or Cloud's `labs` announcements.
- What it does: Adds `GET /v1/organizations/:orgId/projects/:projectId/release-units/:unitId/whats-new` (filtering strictly to `released` Releases with approved `public` notes and a succeeded production `Deployment`), plus RSS/Atom/JSON Feed formats, an `sdk.releases.listWhatsNew()` helper in `@876/projects`, and `whatsNewEligible` status in `release_get` so agents verifying public communication know what is live on the feed. Cloud wires `labs` (`guidanceSources` slot) in Console and Invoice directly to these feeds so teams author product announcements once.
- Builds on: `Release.notes.public`, `Deployment`, `@876/projects` SDK, Cloud `labs` (`editions-feature-map.md`).
- New things needed: `GET .../whats-new` read route + feed serializer; `whatsNew` method on SDK `releases` resource.
- Edition: both (API + SDK); Cloud (Labs integration)
- Size: M
- Clutter risk: low, and how to keep it low — adds only a "Feed URL" link in the Unit page header; consumer apps render the feed in their own UI.
- Open source to leverage: `feed` (MIT) for standards-compliant Atom/RSS/JSON Feed output.
- Plan fit: extends 06b, 10, 16

### I11. Fastlane Store Metadata Export Packet
- Problem: Even after drafting and length-checking Apple (4,000 chars) and Google Play (500 chars) localized notes in Projects, mobile/desktop teams still copy-paste each locale manually into store consoles or Fastlane folders.
- What it does: Adds `eight76 release export-notes <unit> [--version] --format fastlane|json` to the CLI and an "Export store packet" download on Release detail, generating the Fastlane metadata directory layout (`fastlane/metadata/<locale>/release_notes.txt` and Android `changelogs/<buildNumber>.txt` using `Release.buildNumber`) from approved `store` notes.
- Builds on: `Release.notes.store`, `Release.buildNumber`, `cli/src/release.ts`.
- New things needed: `export-notes` CLI subcommand and archive download helper on Release detail.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — button appears only when `ReleaseUnit.distribution === 'store'` or store notes are non-empty.
- Open source to leverage: Fastlane metadata directory convention (MIT ecosystem; 876 only outputs the text files, never runs Fastlane).
- Plan fit: extends 07, 10

### I12. Release-Driven Project & Initiative StatusUpdate Draft
- Problem: Product leads already write periodic `StatusUpdate`s (`project_update_create` / `initiative_update_create`), yet have to manually gather what shipped across Releases since the previous update.
- What it does: Enriches `project_update_draft_context` (and `initiative_update_draft_context` if added) with all `released` Releases and succeeded production `Deployment`s in the Project/Initiative since the last `StatusUpdate`, including approved `public` highlights and `Goal` completion progress. Adds a "Include recent releases" toggle in the Project Update composer so humans and agents draft accurate status updates in one call.
- Builds on: `StatusUpdate`, `project_update_draft_context`, `Initiative`, `Release`, `Deployment`, `Goal`.
- New things needed: Query addition in `project_update_draft_context` service; optional toggle in Project Update editor.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — enriches an existing composer rather than creating a new surface.
- Open source to leverage: none
- Plan fit: extends 06a, 10

### I13. Initial `0.1.0` Capability-Clustered Notes Synthesizer
- Problem: Plan §4 and `guidance/release-notes.md` instruct agents to group the first production release (`0.1.0`) by capability instead of chronology, but `ChangeEntry` rows only carry flat categories (`added`, `fixed`) and PR summaries.
- What it does: When `release_notes_context` runs for `0.1.0` (or `?groupBy=capability`), automatically clusters `ChangeEntry` items by each linked `Issue`'s `SoftwareEntity` (`Product Area` / `Software Feature` / `Subsystem`) and `Goal`, attaching the entity summaries and docs links so the drafting agent produces a coherent capability-organized initial release note without scanning the repo.
- Builds on: `ChangeEntry`, `Issue`, `SoftwareEntity` (`area`, `feature`, `subsystem`), `Goal`, `release_notes_context`.
- New things needed: Capability-grouping pass in `GET /releases/:releaseId/notes-context`.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — purely shapes the JSON returned by `release_notes_context`.
- Open source to leverage: none
- Plan fit: extends 10

---

### Deployments, environments, rollbacks, incidents, health after release

### I14. One-Command Rollback (Redeploy Previous Artifact)
- Problem: D09 states that rollback redeploys a previous release's immutable artifact without rebuilding and `Deployment` has `replacesDeploymentId` and `rolled-back`, yet Phase 07 lacks a rollback command and `deployments.service.ts` lacks an atomic rollback transition.
- What it does: Adds `eight76 deploy rollback <unit> --env production [--to <0.x.y>] [--reason "..."]`, `POST /deployments/:deploymentId/rollback` (requiring `deployments.promote`), `deployment_rollback` MCP tool (or mode on `deployment_record`), and a "Roll back" button on Organization → "What's deployed" / Release detail. Resolves the latest non-`withdrawn` succeeded `Release`, triggers the provider deploy for that exact `tag`/`artifact`, creates the new `Deployment` with `replacesDeploymentId`, marks the faulty deployment `rolled-back`, and prompts whether to mark the faulty `Release` `withdrawn`.
- Builds on: `Deployment`, `Release`, `cli/src/deploy.ts`, `deployments.promote`.
- New things needed: Rollback endpoint + service method; `rollback` subcommand in `cli/src/deploy.ts`; `deployment_rollback` MCP tool.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — one overflow action next to the active deployment row, gated by `deployments.promote`.
- Open source to leverage: none
- Plan fit: extends 06a, 06b, 06c, 07, 08

### I15. Post-Deploy Smoke Check & `Verification` Attachment
- Problem: Plan §3 step 11 calls for post-deploy health watching, and `Deployment` already has a `verificationId` column, yet nothing runs or attaches a smoke check after `eight76 deploy` finishes.
- What it does: Supports optional `smokeUrl` (expected HTTP 200/JSON check) or `smokeCommand` in `ReleaseUnit.deployConfig`. After `eight76 deploy` succeeds, the CLI runs the probe, records a `Verification` linked to `Deployment.verificationId`, and prints a direct rollback command (`eight76 deploy rollback ...`) plus notifies the release actor if the check fails. Agents can also post external smoke results via `verification_create` linked to the deployment.
- Builds on: `Deployment.verificationId`, `ReleaseUnit.deployConfig`, `Verification`, `Notification`.
- New things needed: `smokeUrl` / `smokeCommand` keys in `deployConfig` schema; post-deploy check runner in `cli/src/deploy.ts`.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — surfaces only as a green/red check badge beside the `Deployment` row.
- Open source to leverage: none (standard HTTP `fetch` / subprocess exit status)
- Plan fit: extends 07, 08

### I16. Escaped Defect & Post-Release Regression Attribution
- Problem: `escaped_defect_record` (`ExecutionReview.escaped = true`) and Bug `Issue`s capture defects found after work completes, but nothing ties them back to the `Release` or `Deployment` that shipped the bug.
- What it does: Adds an optional `introducedInReleaseId` link on Bug `Issue`s and `escaped_defect_record` (exposed on Issue detail, `issue_update`, and `escaped_defect_record`), shows a "Known regressions" panel on Release detail, feeds active regressions into `release_notes_context` ("Known issues"), and surfaces a warning in `release_status` when cutting a patch on a unit with an unresolved regression.
- Builds on: `ExecutionReview` (`escaped_defect_record`), `Issue`, `Release`, `Deployment`, `release_notes_context`.
- New things needed: Optional `introducedInReleaseId` field on `Issue` (or typed `ReleaseIssueLink` role `introduced | fixes`); warning chip in `release_get` and UI.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — section appears on Release detail only when at least one regression is linked.
- Open source to leverage: none
- Plan fit: extends 06a, 08, 10

### I17. Pre-Deploy Migration Detection & Explicit Step Check
- Problem: D15 dictates that database migrations run as an explicit release step before the service deploy rather than during a web build, yet nothing warns operators or agents when a candidate release includes new migration files.
- What it does: During `eight76 release prepare`, scans the release commit range for files matching `ReleaseUnit.deployConfig.migrationGlobs` (defaulting to `**/prisma/migrations/**`) and stores `migrationFiles[]` on `Release.artifact`. Before deploying to staging or production, `eight76 deploy` and `deployment_record` (and the UI Release detail page) highlight the pending migration files and look for a matching `Verification` (`migration:<env>:<commitSha>`) before proceeding (advisory unless org enables strict migration verification).
- Builds on: `Release.artifact`, `ReleaseUnit.deployConfig`, `Verification`, `cli/src/release.ts`, `cli/src/deploy.ts`.
- New things needed: Migration path scan in `cli/src/release.ts`; pre-deploy notice in `cli/src/deploy.ts` and Release detail.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — completely hidden for releases that touch no migration paths.
- Open source to leverage: none
- Plan fit: extends 07, 08, 11

### I18. Provider Webhook Ingestion (Vercel, Netlify, GitHub)
- Problem: When a deployment happens outside an interactive CLI terminal (for instance a Vercel production branch build or a GitHub Release created in the web UI), Projects remains unaware unless someone manually runs `eight76 deploy record`.
- What it does: Adds signed webhook receiver adapters under `apps/api/src/modules/webhooks` for Vercel (`deployment.succeeded` / `error`), Netlify (`deploy-succeeded` / `failed`), and GitHub (`release`, `deployment_status`), resolving the matching `Release` by `tag` / `commitSha` / `release/<app>` branch and upserting the `Deployment` idempotently by `providerDeployId`. Agents inspecting `release_get` or `release_status` see real-time provider state without manual recording.
- Builds on: `apps/api/src/modules/webhooks`, `apps/api/src/modules/integration`, `Deployment`, `Release`.
- New things needed: Provider signature verifiers + payload mappers in `webhooks`; unique index on `(tenantId, provider, providerDeployId)` on `Deployment`.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — configured in existing Project/Organization Integration settings; zero new workspace clutter.
- Open source to leverage: none
- Plan fit: extends 06b, 11

### I19. Environment Drift & "Compare Staging vs Production" Drawer
- Problem: Organization → "What's deployed" lists current versions side by side, but operators cannot quickly see *what* actually differs between staging and production (or how many days production has trailed staging).
- What it does: Adds a "Compare" action on each row of "What's deployed" (and `GET /organizations/:orgId/deployments/compare?from=<releaseId>&to=<releaseId>`, plus `eight76 release status --compare` / `release_compare` MCP tool) showing the exact `ChangeEntry` list, breaking flag, migration presence, and `billOfMaterials` package diffs between production and staging/latest, plus subtle soak-age tags (`Staging 5d ahead`).
- Builds on: `Deployment`, `Release`, `ChangeEntry`, `Release.billOfMaterials`, "What's deployed" view.
- New things needed: Derived compare endpoint + MCP tool `release_compare`; slide-over drawer in UI.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — keeps the 6-column table intact and opens diffs on demand in a drawer.
- Open source to leverage: none
- Plan fit: extends 06b, 06c, 08

### I20. Deployment Freeze & Maintenance Window Advisories
- Problem: During a database migration, Cloud pin upgrade, or billing cutover window, teams rely on ad-hoc chat messages to hold off production deploys.
- What it does: Adds an optional `releases.deployFreeze` preference (organization or Project scope: `{ active, mode: 'off' | 'warn' | 'block', until, reason }`, default `off`). When active, `eight76 deploy --prod`, `deployment_record`, `guidance_resolve`, and the "What's deployed" header show the freeze notice and reason, blocking only if `mode === 'block'` (with optional break-glass `--force-reason` audit event for `deployments.promote`).
- Builds on: `Preferences` (lockable org/project setting), `cli/src/deploy.ts`, `deployments.service.ts`, `guidance_resolve`.
- New things needed: `releases.deployFreeze` preference definition in `sdk/src/preferences/catalog.ts`; check in `deployments.service.ts`.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — banner appears only while a freeze window is active.
- Open source to leverage: none
- Plan fit: extends 06a, 08

---

### SDKs and their consumers: adoption, "behind" views, breaking-change impact, deprecations, migration help

### I21. Deduplicated Consumer Adoption Issues (Implementing D10)
- Problem: D10 describes opening an adoption Issue (`Adopt @876/billing 0.3.1`) in each consumer Project when an SDK releases, yet Phase 06 only computes `consumers(unit)` on read; without deduplication, rapid patch releases would flood consumer backlogs.
- What it does: Adds an opt-in preference/unit toggle `releases.autoOpenAdoptionIssues` (default `false`) plus a manual "Notify behind consumers" button and `eight76 release notify-consumers <unit>`. Creates at most **one** open adoption Issue per `(consumerProject, producerUnit)` pair (keyed externally) — updating its target version and appending intermediate `ChangeEntry` lines when `0.3.2` and `0.3.3` ship before `0.3.1` is adopted — and automatically resolves/closes it when the consumer publishes a `Release` whose `billOfMaterials` includes `>=` that producer version.
- Builds on: `Issue`, `ChangeEntry`, `Release.billOfMaterials`, `SoftwareRelation` (`uses`/`consumes`), `AutomationRule`.
- New things needed: `syncConsumerAdoptionIssues` service function with external dedupe key; unit setting `autoOpenAdoptionIssues`.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — off by default, and maintains a single living Issue per dependency rather than N tickets.
- Open source to leverage: none
- Plan fit: extends 06a, 08 (fulfills D10)

### I22. Transitive Breaking-Change Blast-Radius Simulator
- Problem: Before preparing a breaking `0.MINOR.0` release (D11), maintainers and agents need to see the *transitive* impact (for example `@876/core` → `@876/billing` → `invoice-app` and `console-app`) and live production deployments at risk before merging or preparing.
- What it does: Adds `GET /release-units/:unitId/impact`, `release_impact` MCP tool, `eight76 release impact <unit>`, and an "Impact preview" drawer on the Unit page. Walks transitive `uses`/`consumes` relations and production `billOfMaterials`, returning direct vs transitive consumers, whether each runs via `workspace` or pinned `registry`, currently deployed prod versions, and a one-click "Scaffold coordinated Goal (D11)" action creating the Goal and consumer Issues.
- Builds on: `SoftwareRelation`, `Release.billOfMaterials`, `Deployment`, `Goal`, `Issue`.
- New things needed: Transitive dependency resolver in `release-units.service.ts`; `release_impact` MCP tool; Unit-page impact drawer.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — hidden behind an "Impact preview" button on the Unit page and triggered in CLI on breaking changes.
- Open source to leverage: none
- Plan fit: extends 06a, 06c, 08

### I23. Active Client Version Rollup (`x-projects-client-version`)
- Problem: D03 switches outdated-client detection to `x-projects-client-version` (`0.x.y`) compared against `MIN_CLIENT_VERSION`, but operators cannot see which `0.x.y` versions of CLI, MCP, or SDK consumers are still hitting the API before raising `MIN_CLIENT_VERSION`.
- What it does: Aggregates observed `x-projects-client-version` + client identifier counts per day (privacy-safe aggregated counters, no PII) in `client-compatibility.ts` / `metrics`, rendering an "Active clients in last 14d" card on `sdk-library` / `tool-contract` / `cli` Unit pages and exposing `GET /release-units/:unitId/client-versions` (and `release_status` summary) so agents and maintainers know if raising `MIN_CLIENT_VERSION` will cut off live callers.
- Builds on: `apps/api/src/http/middleware/client-compatibility.ts` (Phase 03a), `apps/api/src/modules/metrics`, `ReleaseUnit`.
- New things needed: Aggregated daily counter rollup per `(unitPackageName, clientVersion)`; compact card on SDK Unit page.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — displayed only on client/SDK/CLI/MCP release units.
- Open source to leverage: none
- Plan fit: extends 03a, 08

### I24. Release Support Lifecycle, Deprecation & EOL Timeline
- Problem: Plan §3 step 12 names supported versions, deprecation notices, and end of life, but `Release.status` only has `withdrawn` (which means retracted/pulled, not "0.2.x is deprecated; upgrade to 0.3.x by date X").
- What it does: Adds optional `supportStatus` (`active | maintenance | deprecated | eol`), `deprecatedAt`, `eolAt`, `deprecationNotice`, and `supersededByReleaseId` on `Release`. Renders a clear deprecation/EOL notice on the Release detail page, SDK Unit page, Docs hub API reference, and in `release_status` / `release_get` / `guidance_resolve` whenever a consumer's production `billOfMaterials` still pins a deprecated or EOL version.
- Builds on: `Release`, `Release.billOfMaterials`, `DocsPage`, `release_status`, `release_get`.
- New things needed: 5 optional fields on `Release` (single additive migration); support-status controls in Release detail settings.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — default is `active` with no extra badge until someone marks a release `deprecated` or `eol`.
- Open source to leverage: none
- Plan fit: extends 06a, 08

### I25. AI-Executable Migration Steps & `brief_context` Auto-Injection
- Problem: When an AI agent picks up an adoption Issue (`Adopt @876/billing 0.4.0`) for a breaking change, it only sees a brief summary unless it manually inspects the producer's PRs and Upgrade notes.
- What it does: Lets `Release.notes.upgrade` store optional structured `migrationSteps[]` (old symbol → new symbol, before/after snippet, optional codemod command), and updates `brief_context` and `issue_brief` to automatically attach the producer `Release`'s `notes.upgrade` and breaking `ChangeEntry` entries whenever the Issue is linked to that `Release` or has an adoption external ref.
- Builds on: `Release.notes.upgrade`, `ChangeEntry.migration`, `brief_context`, `issue_brief`.
- New things needed: Optional `migrationSteps` structured array in `notes.upgrade` JSON; injection rule in `brief_context`.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — purely enriches existing `Upgrade` notes and agent `brief_context` payloads.
- Open source to leverage: `jscodeshift` (MIT) / `ast-grep` (MIT) — referenced as optional codemod hints in `migrationSteps`, executed locally by developer/agent, never by the 876 server.
- Plan fit: extends 10

### I26. Renovate Config Generator & Adoption PR Correlator
- Problem: D06 adopts Renovate after packages leave the monorepo, which will generate dependency PRs in consumer repositories that look unrelated to open adoption Issues unless correlated back to 876.
- What it does: Adds `eight76 release renovate-config` (reads the organization's `SoftwareRelation`s and `ReleaseUnit`s to emit a valid `renovate.json` with `packageRules` grouping each service + capability SDK and pinning exact `0.x.y` versions per D05), and extends `code_reconcile` / `development-links` to match incoming Renovate PRs bumping `@876/<pkg>` to open adoption Issues in that consumer Project.
- Builds on: `SoftwareRelation`, `ReleaseUnit`, `CodePullRequest`, `code_reconcile`, `Issue`.
- New things needed: `renovate-config` subcommand in `cli/src/release.ts`; matching rule in `apps/api/src/modules/development-links`.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — CLI generator plus automatic PR-to-Issue linking, zero new UI screens.
- Open source to leverage: Renovate (`renovatebot/renovate`, AGPL-3.0) configuration schema only (`recommend it` / generate `renovate.json`).
- Plan fit: extends 07, 17 (post-split support)

### I27. Honest BoM & Workspace Boundary Audit
- Problem: Inside the monorepo, `workspace:*` hides deep internal imports (`@876/ui/src/...`), undeclared workspace dependencies, and cross-domain coupling like D18 (`@876/ui` importing domain SDKs), making pre-split `billOfMaterials` misleading.
- What it does: Extends `cli/src/bill-of-materials.ts` (`eight76 release status --audit-deps` and `release prepare`) to cross-check actual source imports inside a `ReleaseUnit`'s `sourcePath` against declared `package.json` dependencies and `SoftwareRelation`s, flagging deep non-exported imports and undeclared edges as warnings (recorded as a `Verification` on the unit and surfaced on the Unit page's "Uses" table).
- Builds on: `cli/src/bill-of-materials.ts`, `SoftwareRelation`, `Verification`, Unit page "Uses" table, D09, D18.
- New things needed: Workspace import/export boundary check in `cli/src/bill-of-materials.ts`; warning badge in Unit "Uses" table.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — folds directly into existing "Uses" table rows as a warning tag (`Deep import`).
- Open source to leverage: `@manypkg/get-packages` (MIT) and `dependency-cruiser` (MIT) or `knip` (ISC) for static import graph checks.
- Plan fit: extends 07, 08, 17

---

### Shared rules, skills and agent instructions across Projects and repositories

### I28. Side-by-Side Diff & `--propose-upstream` for `edited` Shared Rules
- Problem: When `eight76 guidance check` flags `edited` because an engineer or agent improved a shared rule locally in one repository, overwriting it with `guidance sync` feels destructive and extracting it manually is tedious.
- What it does: Enhances `eight76 guidance diff <slug>` with `--all`, `--format json`, and `--propose-upstream` (submits the repository's local edits as a new **draft** revision on the organization `GuidanceArtifact` via `guidance.draft`, keeping the published revision intact until reviewed), and adds a side-by-side diff modal inside Organization → Shared rules when inspecting `edited` or `behind` repositories (also useful for reconciling the 37 drifted files in Phase 13).
- Builds on: `cli/src/guidance-sync.ts`, `GuidanceArtifact` draft-revision workflow, Shared rules page (14b).
- New things needed: `--all` / `--propose-upstream` flags in `cli/src/guidance-sync.ts`; diff viewer modal in Shared rules UI.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — opens only in a modal when clicking an `edited` or `behind` status pill.
- Open source to leverage: `diff` (`jsdiff`, BSD-3-Clause) for line/word diffs in CLI and web UI.
- Plan fit: extends 14b, 15

### I29. Canary Rule Testing & Multi-Repo Rollout Campaign
- Problem: Updating a shared rule across 3+ repositories creates a ragged rollout where repos stay `behind` indefinitely, while pushing an untested rule revision straight to stable can disrupt every agent session at once.
- What it does: Reuses 876's existing **canary/stable** channel on `GuidanceArtifact`: adds `--channel canary` to `GET /guidance/for-repository` and `eight76 guidance sync --channel canary` so one pilot repository can test a new rule revision in a PR before `promote-stable`. Adds a "Rollout progress" indicator on Shared rules detail and `eight76 guidance rollout <slug>` to open/update sync Issues in each `behind` repository's Project.
- Builds on: Existing `GuidanceArtifact` canary/stable lifecycle (`docs/architecture/projects-guidance.md`), `eight76 guidance sync`, `Issue`, Shared rules page.
- New things needed: Optional `channel` query param on `for-repository` and CLI `sync`; rollout progress summary on Shared rules UI.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — reuses existing canary/stable states rather than adding a separate rollout engine.
- Open source to leverage: none
- Plan fit: extends 14b, 15

### I30. Shared-Rule Instruction & Token Budget Indicator
- Problem: Context windows fill up fast, and shared rules delivered both into `.agents/` files and via `guidance_resolve` can quietly bloat over time across dozens of rules and skills.
- What it does: Computes line count, byte size, and estimated token footprint per `GuidanceArtifact` and total assigned budget per repository/Project on the Shared rules page, Project → Rules and skills settings, and in `guidance_resolve` metadata. Warns (non-blocking by default; configurable via `guidance.maxRuleLines`) when a rule or a repository's combined always-loaded rules exceed a sensible context budget.
- Builds on: `GuidanceArtifact`, `guidanceApplicabilitySchema`, Shared rules page (14b), `guidance_resolve`.
- New things needed: Size/token-estimate computation in `guidance.service.ts`; compact column (`~350 tok`) on Shared rules table.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — one compact metric column and an optional warning badge when over budget.
- Open source to leverage: none (simple line + UTF-8 byte/4 heuristic avoids heavyweight tokenizer deps)
- Plan fit: extends 14a, 14b

### I31. Cross-Repo Broken-Link Check in `guidance check`
- Problem: Phase 13 specifically hunts for links inside `.agents/` rules that point to files existing in only one repository; after centralizing rules, it is still easy for an author to link a monorepo-only path inside a shared rule.
- What it does: Extends `eight76 guidance check` (and leverages `pnpm check:instructions` checks) to scan relative Markdown links in all synced `.agents/rules/*.md` and `.agents/skills/*/SKILL.md` files against the current repository's working tree, adding `broken-link` findings to the posted `standards-checks` `Verification` and surfacing them on the Shared rules page before the rule is rolled out further.
- Builds on: `cli/src/guidance-sync.ts`, `Verification` (`standards-checks`), `check:instructions`.
- New things needed: Relative markdown path check in `cli/src/guidance-sync.ts`; `broken-link` finding kind in `standards-checks`.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — folds straight into `guidance check` CLI output and existing repository status column.
- Open source to leverage: none (lightweight regex markdown-link parser + `fs.existsSync`)
- Plan fit: extends 15

### I32. Standards-Snapshot Audit ("Which Releases Ran Under Rule Rev N?")
- Problem: `Release.standardsSnapshot` records `slug@revision` at tag time, yet without a reverse query it is merely a static JSON blob instead of a useful audit tool.
- What it does: Adds a "Standards snapshot" collapsible block on Release detail (flagging any rule that was `behind` or `edited` at the release's tag commit), adds a "Releases under this revision" tab in the Shared rule detail drawer (`GET /guidance/:id/releases`), and exposes `standardsAudit` in `release_get` and `guidance_get` (and `eight76 guidance check --against-release <release>`) so agents and maintainers can trace which production releases shipped before or after a rule fix.
- Builds on: `Release.standardsSnapshot`, `GuidanceArtifact`, `Deployment`, Release detail, Shared rules page.
- New things needed: Reverse lookup query over `Release.standardsSnapshot` in `releases.service.ts`.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — collapsed inside Release → Contents and a secondary tab in the Shared rule drawer.
- Open source to leverage: none
- Plan fit: extends 08, 14b, 15

### I33. `sourceMode: repository` Auto-Publish & Console Server-Guidance Bridge
- Problem: Community organizations choosing `sourceMode: repository` (Git-canonical rules per D13) lack an automated path to push merged Git edits into 876 revisions, while Cloud users already editing Server Guidance in Console risk having two places to manage Efesto's rules.
- What it does: Adds `eight76 guidance publish-from-repo` (plus a GitHub push webhook adapter) for `sourceMode: repository` artifacts so changes merged to `main` in the canonical standards repo update and publish the artifact in 876 Projects with commit provenance. In Cloud (`apps/console`), adds the Project/Repository applicability picker and drift badge to Console's Server Guidance view (or deep-links directly to Projects' Shared rules page) so there is one management path.
- Builds on: `GuidanceArtifact` (`sourceMode`), `webhooks`, Console `console-administration` (Cloud), Shared rules page (14b).
- New things needed: `publish-from-repo` CLI/API handler; Cloud Console UI link/adapter in `apps/console`.
- Edition: both (`sourceMode: repository`); Cloud (Console bridge)
- Size: M
- Clutter risk: low, and how to keep it low — hides `publish-from-repo` unless `sourceMode === 'repository'` and avoids duplicating the Shared rules table in Console.
- Open source to leverage: none
- Plan fit: extends 14a, 15, 16

---

### The Software map and docs as they relate to releases

### I34. Release-Scoped Docs Readiness ("Docs Due Before Release")
- Problem: Progressive Docs (`docs_check`, `docs_gaps`) operates per Run/merge, not per `Release`. When `docs.gate` defaults `off`, a unit can merge a dozen changes and reach `release prepare` with stale API docs and missing `contract`-tier pages.
- What it does: Adds `GET /releases/:releaseId/docs-readiness` (exposed in `release_get`, `release_notes_context`, `eight76 release status`, and Release detail's Readiness summary) that aggregates `docs.gaps.ts` across all paths changed by the release's `ChangeEntry` commits and the `ReleaseUnit`'s `SoftwareEntity` subtree. Lists `stale` / `draft` pages and missing required pages, with one click (or MCP action) to spawn a `documentation` `Brief` before publishing. Advisory by default.
- Builds on: `SoftwareEntity`, `DocsPage`, `docs.gaps.ts`, `Brief` (kind `documentation`), `Release`, `ChangeEntry`.
- New things needed: Aggregated docs-readiness function in `apps/api/src/modules/docs/docs.gaps.ts` called by `releases.service.ts`.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — renders as one row (`Docs: 2 stale, 1 stub`) inside the Release readiness indicator (I1).
- Open source to leverage: none
- Plan fit: extends 06a, 08, 10

### I35. Versioned Generated API & SDK Reference Snapshots per Release
- Problem: `docs_collect_reference` currently overwrites the latest reference pages (`openapi`, `876-error-registry`, `typedoc`, `mcp-tools`, `schema`) at `main`, so integrators pinned on `0.3.1` cannot browse the `0.3.1` contract or diff it against `0.4.0`.
- What it does: Allows `docs_collect_reference` (and `eight76 release publish --collect-docs`) to associate a generated reference snapshot with a `releaseId` / `version` (`0.x.y`), keeping immutable per-release snapshots alongside `Latest (main)`. Adds a version selector (`0.4.0 (prod)` vs `0.3.1` vs `main`) and a structural breaking-change diff tab inside the Docs hub two-column reference reader; `docs_gaps` / AI agents can query a specific released contract version.
- Builds on: `docs_collect_reference` (`apps/api/src/modules/docs`), `DocsPage`, `Release`, Docs hub two-column reader.
- New things needed: Optional `releaseId` / `version` key on reference snapshots in `docs.prisma`; version switcher and diff view in `src/features/docs`.
- Edition: both
- Size: L
- Clutter risk: low, and how to keep it low — version dropdown defaults to current production release and hides when a unit has only one snapshot.
- Open source to leverage: `oasdiff` (Apache-2.0) for structural OpenAPI diffs and breaking-change detection.
- Plan fit: new phase (post-10 docs versioning)

### I36. Live Environment Overlay on the System Map
- Problem: Progressive Docs' `System map` renders `SoftwareEntity` nodes and cross-Project `uses`/`calls` relations, while "What's deployed" is a flat table; engineers debugging cross-service behavior cannot see live versions directly on the architecture graph.
- What it does: Adds an opt-in "Show live versions" toggle to the existing `System map` view (`docs-system-views`) backed by `includeDeployments=true` (also exposed in `software_context` and `release_units_list` MCP responses), annotating each entity bound to a `ReleaseUnit` with its derived production/staging version (`Deployment`) and highlighting `uses`/`consumes` edges where a consumer runs a behind or breaking-behind version.
- Builds on: `System map` (`docs-system-views`), `SoftwareEntity`, `SoftwareRelation`, derived `Deployment` and `consumers(unit)`.
- New things needed: Optional `includeDeployments` enrichment in system-map API; toggle control in `src/features/docs`.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — off behind a single toggle on an existing view, adding zero new pages.
- Open source to leverage: none
- Plan fit: extends 08

### I37. "Shipped in Release" Strip on `Docs why` and `What changed`
- Problem: The `Why it is this way` panel (`docs/why`) and `What changed` view show Decisions and completed Runs for a `SoftwareEntity`, but do not tell a reader whether a change has actually shipped to production or is still sitting unreleased on `main`.
- What it does: Enriches `GET /docs/why` (`docs.why.ts`) and `What changed` with the derived `Release` + production `Deployment` state for each Run/Issue (via `ChangeEntry`), showing badges such as `Shipped in Invoice 0.4.0 (2026-12-03)` or `Merged to main — unreleased`. Agents calling `software_context` see the same shipped-status provenance.
- Builds on: `docs.why.ts`, `What changed` view, `software_context`, `ChangeEntry`, `Release`, `Deployment`.
- New things needed: Join helper from Run/Issue → `ChangeEntry` → `Release` → `Deployment` in `docs.why.ts`.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — adds one inline pill per Run row inside existing panels.
- Open source to leverage: none
- Plan fit: extends 08

---

### The monorepo split and multi-repository work

### I38. Repeatable Split-Readiness `Verification` & Blocker Tracker
- Problem: Phase 17 produces a static Markdown report (`17-split-readiness-report.md`) of split blockers (deep imports, cross-workspace test imports, D18 `@876/ui` domain coupling, env ownership), which goes out of date as soon as teams start fixing blockers.
- What it does: Turns the Phase 17 checks into `eight76 release split-check <unit>` (and `GET /organizations/:orgId/release-units/split-readiness`), posting a `Verification` (`split-readiness`) against the unit's `SoftwareEntity` with blocker count, `node_modules`-free size, and `Stage 0` `git sparse-checkout` / `splitsh-lite` path lists. Surfacing a compact "Split readiness" column/filter on Unit settings links each blocker directly to its cleanup Issue (such as D18 UI cleanup).
- Builds on: `ReleaseUnit`, `SoftwareEntity`, `Verification`, `Issue`, D16, D18.
- New things needed: `split-check` CLI command; `split-readiness` Verification check kind; collapsible card on Unit page.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — tucked inside a collapsible card on Unit settings/detail, invisible if a unit is already standalone.
- Open source to leverage: `splitsh-lite` (MIT), `git-filter-repo` (MIT/GPL-2.0-only), `dependency-cruiser` (MIT).
- Plan fit: extends 17

### I39. Cross-Repo Local `link:` Helper & Pre-Release Dirty-Override Guard
- Problem: Plan §13 notes that once units live in separate repositories, cross-repo local development uses uncommitted `pnpm.overrides` with `link:../876-billing/packages/billing`, risking accidental commits or releases pointing at local paths.
- What it does: Adds `eight76 dev link <unit> [--path <dir>]` and `unlink` in the CLI (configuring a local gitignored override or `pnpm-workspace.yaml` patch using registered `Repository` metadata), paired with a mandatory pre-flight guard inside `eight76 release prepare` and `publish` that aborts if `package.json` or `pnpm-lock.yaml` references any `link:` or `file:` dependency outside the repository.
- Builds on: `Repository`, `ReleaseUnit`, `cli/src/release.ts`, `cli/src/bill-of-materials.ts`.
- New things needed: `link:`/`file:` lockfile guard in `cli/src/release.ts`; optional `dev link|unlink` subcommand in `cli`.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — CLI-only guard and helper; zero UI surface.
- Open source to leverage: none
- Plan fit: extends 07

### I40. Repository Transfer Wizard (`repositoryId` & `commit-map` Continuity)
- Problem: Scenario I confirms that updating `ReleaseUnit.repositoryId` keeps history intact, yet extracting a product via `git filter-repo` rewrites commit SHAs and requires shifting `repositoryId`, `sourcePath`, PR/webhook target, and `guidance sync` cleanly.
- What it does: Adds `eight76 release transfer-repo <unit...> --to-repo <repoId> --path <newPath> [--commit-map <file>]` (calling `POST /release-units/:unitId/transfer-repository`), which updates `repositoryId` and `sourcePath` in one audited transaction, optionally imports `git filter-repo`'s `commit-map` to annotate historical `Release.commitSha` references without losing tags or consumers, and immediately runs `eight76 guidance sync` in the destination checkout.
- Builds on: `ReleaseUnit`, `Repository`, `ActivityEvent`, `eight76 guidance sync`, D07, D16.
- New things needed: `POST /release-units/:unitId/transfer-repository` endpoint; `transfer-repo` CLI subcommand.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — CLI/admin-settings operation only during repo splits.
- Open source to leverage: `git-filter-repo` (MIT / GPL-2.0-only) — reads its generated `commit-map` output.
- Plan fit: extends 06a, 07, 17

---

### Agent experience & provenance

### I41. Execution-End Missing Changeset Check & `change_entry_create` MCP Tool
- Problem: AI agents finishing a Run consistently call `docs_check` and `execution_report_submit`, but frequently forget `pnpm changeset`, leaving `release prepare` with missing `ChangeEntry` records later.
- What it does: Updates `docs_check`, `execution_report_submit`, and `session_end` to match the Run's server-recorded changed paths against `ReleaseUnit.sourcePath` and report `missingChangesetsForUnits` when releasable code changed without a changeset or `ChangeEntry` (advisory by default; optionally gated via preference `releases.requireChangesetOnExecution`). Also exposes `change_entry_create` MCP tool so cloud/remote agents without local interactive prompts can record structured `ChangeEntry` rows directly (linked to `issueId` and `executionId`).
- Builds on: `Execution`, `execution_report_submit`, `session_end`, `docs_check`, `ReleaseUnit.sourcePath`, `ChangeEntry`.
- New things needed: Path-to-`ReleaseUnit` matcher in `releases.service.ts`; `change_entry_create` MCP tool; `releases.requireChangesetOnExecution` preference (default `false`).
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — surfaces solely in agent MCP tool responses, with zero added UI.
- Open source to leverage: none
- Plan fit: extends 06a, 06c, 09

### I42. Release-State Awareness in `guidance_resolve`
- Problem: Agents starting work in a repository are not automatically informed about active `candidate` releases, active `deployFreeze` windows, `release/*` hotfix branches, or approaching `MIN_CLIENT_VERSION` deprecation.
- What it does: Enhances `guidance_resolve` so when the resolved Project/Repository has an active `candidate` Release, an active `deployFreeze`, or `workIntent === 'release'`, the response includes a compact two-line `releaseState` summary (`Invoice 0.4.0 candidate awaiting publish; Billing SDK 0.3.1 available`) and auto-attaches `projects/release-notes` / `releases` guidance without requiring the agent to guess slugs.
- Builds on: `guidance_resolve`, `Release`, `ReleaseUnit`, `guidance/release-notes.md`, `preferences`.
- New things needed: Compact `releaseState` lookup in `guidance.service.ts` (`resolve`).
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — adds 1–2 concise lines in MCP `guidance_resolve` only when relevant release state exists.
- Open source to leverage: none
- Plan fit: extends 10, 14a

### I43. Daemon-Routed Non-Interactive Release Execution (`Brief` + Work Auth)
- Problem: D14 designates the 876 daemon (fleet heavy queue) as an authorized runner for release and deploy commands, yet Phase 07's `release prepare` pauses for a manual user `git commit` step, making remote/delegated release runs clumsy.
- What it does: Adds `--non-interactive --commit` flags to `eight76 release prepare` (for delegated `Execution`s running in clean worktrees) and seeds a `release` `Brief` template (`workIntent: release`) so an orchestrator can delegate `prepare → test → Verification → draft notes → candidate` to the daemon, then pause cleanly at the `releases.publish` / `deployments.promote` human-approval boundary unless explicitly authorized by work authorization grants.
- Builds on: `Execution`, `Brief`, `fleet`, `cli/src/release.ts`, work authorization, D14.
- New things needed: `--non-interactive` / `--commit` flags in `cli/src/release.ts`; seeded `release` Brief template in `sdk/src/guidance/seed.ts`.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — CLI flags and seeded agent template only.
- Open source to leverage: none
- Plan fit: extends 07, 14a

### I44. Artifact Provenance, SBOM Attachment & One-Click Verify Command
- Problem: D14 records `sha256`, `commitSha`, machine, and actor in `Release.artifact` today and defers npm OIDC/Sigstore until CI works, leaving `artifact` as an opaque JSON block with no verification UX or SBOM visibility.
- What it does: Standardizes `Release.artifact` fields (`kind`, `url`, `sha256`, `builder`, `builtAt`, optional `sbomUrl` / `sbomSha256`, optional `signatureType: 'sha256' | 'sigstore'`, `bundleUrl`), adds `--sbom` support in `eight76 release publish` (attaching CycloneDX JSON generated from `pnpm-lock.yaml`), displays a one-click "Copy verify command" (`shasum -a 256 ...` or `cosign verify-blob ...`) on Release → Contents, and exposes `GET /releases/:releaseId/provenance` (also in `release_get`).
- Builds on: `Release.artifact`, `Release.billOfMaterials`, `cli/src/release.ts`, `release_get`.
- New things needed: Typed `artifact` schema with optional SBOM/Sigstore fields; `provenance` serializer + UI copy snippet.
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — fits in two rows inside the existing Release → Contents section.
- Open source to leverage: `@cyclonedx/cdxgen` (Apache-2.0) or `syft` (Apache-2.0) for SBOM generation; `cosign` / Sigstore (Apache-2.0) once CI OIDC exists.
- Plan fit: extends 06a, 07, 08

---

### Reporting and insight

### I45. Derived DORA & Delivery Metrics Report (`report_delivery`)
- Problem: Projects already offers `report_work`, `report_health`, `report_time`, `report_budget_variance`, and `report_workload`, yet none report delivery cadence, lead time, or release stability.
- What it does: Adds a derived `report_delivery` service, `/reports/delivery` view, and `report_delivery` MCP tool computed from existing records: **Deployment frequency** (succeeded prod `Deployment`s/week), **Lead time for changes** (median `ChangeEntry` commit / PR merge → first succeeded prod `Deployment`), **Change failure rate** (% of prod `Deployment`s with `failed`, `rolled-back`, or linked `escaped` defect/rollback), and **MTTR** (median failed/rolled-back prod deploy → next succeeded prod deploy), filterable by Project, Unit, and date range.
- Builds on: `Deployment`, `Release`, `ChangeEntry`, `CodePullRequest`, `ExecutionReview` (`escaped`), `apps/api/src/modules/reports`, `apps/api/src/modules/metrics`.
- New things needed: `delivery-report.service.ts` in `reports`; `report_delivery` MCP tool; Delivery report view under `src/features/reports`.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — lives as one new tab inside the existing Reports area instead of adding standalone dashboards.
- Open source to leverage: none
- Plan fit: new phase (delivery reporting)

### I46. "What Customers Received This Month" Cross-Product Ship Log
- Problem: Account managers, support, and leadership need one clean answer to "what user-visible value shipped to production across Invoice, Console, Enterprise, and Projects this month?" without reading 17 developer changelogs or counting unshipped `main` merges.
- What it does: Adds a "Shipped this month" (custom date range + edition filter) view on Organization → "What's deployed", `GET /organizations/:orgId/releases/shipped?from=...&to=...&edition=...`, and `report_shipped` MCP tool. Lists every `Release` whose first succeeded production `Deployment` occurred in the window, grouped by product Project, showing only approved `public` highlights and `userVisible` change entries (excluding internal-only packages unless user-visible), with Markdown/HTML export via `exports`.
- Builds on: `Deployment`, `Release.notes.public`, `ChangeEntry.userVisible`, "What's deployed" page, `apps/api/src/modules/exports`.
- New things needed: Date-window aggregation query in `releases.service.ts`; `report_shipped` MCP tool; secondary tab on "What's deployed".
- Edition: both
- Size: S
- Clutter risk: low, and how to keep it low — implemented as a second tab on the existing "What's deployed" page.
- Open source to leverage: none
- Plan fit: extends 06b, 06c, 08, 10

---

### Customer-facing surfaces

### I47. Client Portal "Releases & What's New" Feed (Cloud)
- Problem: Projects Cloud already gives external clients access to authorized Project progress through `/portal` (`client-portal`), but clients cannot see approved `public` release notes, currently deployed versions, or shipped fixes for their granted Projects.
- What it does: Adds a "Releases" feed inside `/portal` scoped strictly by the client grant's authorized Projects/Units. Displays only `released` Releases that have approved `public` notes and a succeeded production `Deployment` (stripping `internal` logs, `draft`/`candidate` releases, `standardsSnapshot`, Issue keys, and internal paths), and lets clients submit feedback directly into `Triage`.
- Builds on: `client-portal` module (`packages/projects-portal`, Cloud), `Release.notes.public`, `Deployment`, `Triage`.
- New things needed: Portal-safe read serializer in `apps/api/src/modules/portal` / `packages/projects-portal`; `/portal` Releases route.
- Edition: Cloud (`module: client-portal`)
- Size: M
- Clutter risk: low, and how to keep it low — fits naturally inside the existing `/portal` navigation tabs.
- Open source to leverage: none
- Plan fit: extends 16

### I48. Opt-In Public Product Changelog & Feed (`/changelog/[org]/[project]`)
- Problem: Self-hosted Community users and SaaS products (including Projects Community itself) often build or buy a separate changelog site even though 876 already holds their approved `public` and `upgrade` notes and production `Deployment` timestamps.
- What it does: Adds an opt-in `publicChangelogEnabled` toggle (default `false`) on `Project` / `ReleaseUnit` that exposes an unauthenticated read-only page at `/changelog/[orgSlug]/[projectKey]` plus JSON/Atom/RSS feeds. Renders only `released` Releases with approved `public` (and optional `upgrade`) notes and a succeeded production `Deployment`, plus a live production version badge per public unit. Agents can verify live public copy via `release_get`.
- Builds on: `Release.notes.public`, `Release.notes.upgrade`, `Deployment`, `ReleaseUnit`, `Project`.
- New things needed: `publicChangelogEnabled` boolean on `Project`/`ReleaseUnit`; public unauthenticated read route + Next.js SSR page.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — off by default; only adds a single toggle in Project release settings and an external route.
- Open source to leverage: `feed` (MIT) for RSS/Atom/JSON feeds; `Gatus` (Apache-2.0) or `Upptime` (MIT) optionally recommended externally if teams want uptime status beside the changelog.
- Plan fit: new phase (customer surfaces)

### I49. Release Subscriptions (`Follower`) & Outgoing Webhooks
- Problem: Integrators, downstream service teams, and stakeholders want proactive pings when an SDK publishes a breaking `0.x.0` bump or an app finishes a production deploy without polling Projects or GitHub.
- What it does: Extends the existing `Follower` subscription model to `ReleaseUnit` (`all_releases | breaking_only | production_deploys`) via a "Subscribe" button on the Unit page and `release_subscribe` / existing follow APIs, and emits five canonical events (`release.published`, `release.breaking_published`, `deployment.succeeded`, `deployment.failed`, `deployment.rolled_back`) through `WebhookEndpoint` and `AutomationRule` (honouring `filterEnabledRecipients`).
- Builds on: `Follower`, `Notification`, `WebhookEndpoint`, `AutomationRule`, `ReleaseUnit`.
- New things needed: `ReleaseUnit` target support in `Follower`; 5 webhook/notification event emitters in `releases.service.ts` and `deployments.service.ts`.
- Edition: both
- Size: M
- Clutter risk: low, and how to keep it low — one "Subscribe" button in the Unit page header plus standard event checkboxes in Webhook settings.
- Open source to leverage: none
- Plan fit: extends 06a, 08

### I50. Customer Request / Triage Closure Loop ("Shipped to Production")
- Problem: Teams tracking bugs or feature requests in `Triage` (and CRM requests in Cloud) currently mark an Issue done at PR merge, before the fix actually reaches customers in a production `Deployment`.
- What it does: Derives `shippedInDeployment` on `Issue` and `Triage` records by walking `Issue` ← `ChangeEntry` → `Release` → latest succeeded production `Deployment`, showing a `Waiting for release` vs `Shipped in Invoice 0.4.0` pill on Issue/Triage detail and `issue_get`. When a production `Deployment` succeeds, exposes a "Fixed customer requests in this release" list on Release detail and `release_get` so support/CRM teams (or automated Client Portal updates) can close the loop with requesters accurately.
- Builds on: `Triage`, `Issue`, `ChangeEntry`, `Release`, `Deployment`, `issue_get`, `client-portal` (Cloud).
- New things needed: Derived `shippedInDeployment` resolver in `issues.service.ts` / `releases.service.ts`; pill on Issue/Triage detail.
- Edition: both (Issue/Triage linkage); Cloud (Client Portal / CRM requester closure)
- Size: M
- Clutter risk: low, and how to keep it low — appears as a single compact status pill next to the PR links on Issue detail.
- Open source to leverage: none
- Plan fit: extends 06a, 08, 16

---

## Part 2: What to learn from Linear

Facts below are anchored to `docs/projects/linear-compatibility/` (baseline 2026-11-05) and Linear's current documentation checked during this review; any detail whose current behaviour or exact UI/plan gating could not be verified directly is marked **(unverified)**.

| Area | What Linear does | What 876 already has (Steps 3–4 & this plan) | Adopt, improve, or deliberately do not copy |
| --- | --- | --- | --- |
| **Releases & deployment tracking** | Linear's **Releases** feature connects CI/CD (e.g., `linear-release-action` for GitHub Actions) to track environments, versions, and deployment statuses; supports both **Continuous Deployment** (creating a completed release per push to `main` by scanning commits for issue IDs) and **Scheduled Releases** (grouping issues into versions like `1.2.0`); shows release progression in the issue sidebar; can auto-transition issue status on prod deploy; uses Linear Agent to draft release notes from included issues. | `Release` extended with `ReleaseUnit` (`0.x.y`), `ChangeEntry` (from changesets), `Deployment` (`preview \| staging \| production`, `replacesDeploymentId`), `billOfMaterials`, `standardsSnapshot`, 5 generated-then-edited note views (`notes`), and CLI/daemon wrappers. | **Adopt:** issue sidebar showing release/deployment progression (I50) and scheduled train cadence (I3). **Improve:** keep merge separate from production release (D04); track immutable `billOfMaterials` + cross-project SDK consumer lag (D09–D11); ground AI notes strictly in verified entries + deployments (D12, I8). **Do not copy:** auto-creating a production release on every push to `main` as default, or tying release creation tightly to GitHub Actions (D14). |
| **Public changelog & release communication** | Linear publishes `linear.app/changelog` as a polished customer-facing stream of major features, short summaries, and visual context; internally, Linear Agent generates notes from linked issues. | 5 structured views (`changelog`, `internal`, `public`, `upgrade`, `store`) generated from one `ChangeEntry` source (D12); no public `/changelog` page or in-app feed yet. | **Adopt:** Linear's discipline of plain-language customer highlights separated from engineering tickets (already in D12), plus a clean public `/changelog` page and feed (I48, I10). **Improve:** enforce anti-leak guards (no Issue keys, no premature "shipped" claims, strict store character limits, locale staleness tracking in I7–I9). |
| **Project updates & Pulse** | Structured Project & Initiative updates carry explicit health (`On track`, `At risk`, `Off track`), broadcast to Slack channels with rich unfurls, and aggregate into **Pulse** — a workspace-wide feed (`For me`, `Popular`, `Recent`) with daily/weekly Inbox summaries. | `StatusUpdate` (`project_update_create`, `project_update_draft_context`, `initiative_update_create`), `Project.health` (`no-signal \| on-track \| at-risk \| off-track`, never inferred), `Notification`, `Follower`, `Discussion`. No Pulse-style digest feed or release-to-update synthesis yet. | **Adopt:** feed-style digest + Slack/webhook delivery for Project/Release updates and feeding shipped `Release` highlights straight into `project_update_draft_context` (I12). **Improve:** preserve 876's strict rule that health is never silently inferred while letting releases supply factual "what shipped since last update" evidence. |
| **Initiatives & Milestones** | **Initiatives** group Projects around company-level efforts with hierarchy and rollups; **Project Milestones** group Issues within a Project toward deliverable checkpoints. | `Initiative` (with hierarchy, rollups, `InitiativeProject`) and `Goal` (canonical equivalent of Linear Project Milestone per `linear-compatibility/plan.md`). | **Adopt:** keeping Goal/Milestone rollups clear across Projects (D07/D11). **Improve:** let a `Goal` visualize its cross-unit producer-first rollout order (`Release train` view in I2) rather than inventing a separate "release of releases" table. **Do not copy:** adding a parallel Milestone model. |
| **Cycles** | Team-scoped repeating timeboxes with cadence, auto-creation, unfinished-issue rollover, cooldown periods, and preserved historical cycle snapshots. | `Cycle` exists in `work-structure.prisma`, currently tenant/Project-scoped without recurrence, rollover, or cooldown (`linear-compatibility/feature-matrix.md`). | **Adopt:** Cycle cadence/rollover maturity tracked in `linear-compatibility` (L1) and optional release-train alignment with Cycle end dates. **Do not copy:** forcing teams to fit releases inside Cycles—units keep independent release cadences (`manual` or `train`) orthogonal to work Cycles. |
| **GitHub / GitLab integration** | Matches issues via branch name (with *"Copy git branch name"* shortcut that assigns & moves issue to *In Progress*), PR/MR title, and closing (`closes`/`fixes`/`resolves`/`completes`) vs non-closing (`ref`/`part of`/`related to`) magic words; automates status transitions on draft/open, review requested, and merged; offers **Diffs** for code review **(unverified whether Diffs supports GitLab or GitHub only)**. | `CodePullRequest`, checks, reviewers, magic words, `IssueDevelopmentLink`, `code_branch_name_get`, `code_branch_create`, `code_reconcile`, `development_reconcile`. | **Adopt:** automatic status transitions when PRs open/merge and matching PR trailers/commits automatically to `ChangeEntry`s and Renovate adoption PRs (I26). **Improve:** extend development linking from `PR merged` all the way to `Release candidate → Released → Production Deployment` so "Done on main" is visibly distinct from "Live in production" (I50). |
| **Triage & Linear Asks** | Per-Team **Triage** inbox for incoming/unplanned items; **Snooze** (`H`) hides until a chosen time or new activity; **Mark as duplicate** (`3` / `MM`) merges attachments, customer requests, and synced threads; **Triage Responsibility** routes ownership; **Linear Asks** turns Slack, Email, and Web Forms into triaged issues with synced threads. | `Triage` (`src/features/triage`, partial), `AutomationRule`, `issue_mark_duplicate` / duplicate action (`issue-duplicate-action.tsx`), `Captures` (`capture_create`). No snooze wake-on-activity, no Asks-style email/Slack intake **(unverified if captures covers Slack)**, no triage category in `WorkflowState`. | **Adopt:** Snooze-until-activity and automatic attachment/requester merging on duplicate. **Improve:** close the triage loop at **production deployment** ("your reported fix just went live in `0.4.0`", I50) rather than at PR merge. **Do not copy:** locking basic triage routing behind an Enterprise tier. |
| **Insights** | Real-time analytics over workspace issues (allocation, bug velocity, estimation accuracy, workflow bottlenecks), gated to Business/Enterprise plans. | `apps/api/src/modules/metrics` and `reports` (`report_work`, `report_health`, `report_time`, `report_budget_variance`, `report_workload`); no delivery/DORA metrics yet. | **Adopt:** clean, filterable time-series insights inside `reports`. **Improve:** add delivery & DORA metrics derived directly from `Deployment`, `ChangeEntry`, and `escaped_defect_record` (`report_delivery`, I45) and cross-product monthly ship summaries (I46). **Do not copy:** gating delivery insights only to high-tier plans (keep shared in Community & Cloud). |
| **Customer Requests** | Attaches customer identities and metadata (revenue, tier, company size from CRM/support tools like Intercom, Zendesk, Front, Slack, Salesforce) directly to Issues so teams prioritize by customer impact. | Marked `missing` in `linear-compatibility/feature-matrix.md`; Cloud has `client-portal` and monorepo has `876 CRM`. | **Adopt:** first-class customer demand links on Issues (via Cloud CRM / Client Portal) rather than burying requests in comments. **Improve:** show clients in `/portal` when their requested fix actually reaches production (I47, I50). **Do not copy:** coupling Community core schemas to proprietary CRM syncs—keep CRM/Portal linkage gated cleanly in Cloud. |
| **Interaction speed & density** | Fast keyboard-first command menu, clear keyboard shortcuts (`H`, `MM`, etc.), optimistic updates, low visual clutter despite high capability. | `projects-command-menu.tsx` (`cmdk`, partial shortcut coverage), consistent detail views. | **Adopt:** command-menu actions for release operations (`Prepare release`, `Copy verify command`, `Compare staging vs prod`) and progressive disclosure (summary pills, drawers on demand) so the UI stays crisp. **Do not copy:** hiding AI-agent observability; expose the same crisp structure over MCP and CLI. |

---

## Part 3: Open source to leverage

Only open-source projects relevant to this plan are listed below, with how 876 Projects uses them (never replacing 876's surface role or violating D06/D14).

| Project | Area | What it does | How 876 would use it | Licence |
| --- | --- | --- | --- | --- |
| **Changesets** (`changesets/changesets`) | Release tooling & changelogs | Captures per-PR intent in `.changeset/*.md`, bumps SemVer (`0.x.y`), updates `CHANGELOG.md` and workspace dependents. | **Wrap it:** CLI `release prepare` wraps `changeset version` (selective file isolation) and reads `.changeset/*.md` + `CHANGELOG.md`. | MIT |
| **Turborepo** (`vercel/turborepo`) | Release/test graph | Monorepo task runner and affected-package graph (`--filter=...[origin/main]`). | **Read its output / run in local checks:** determines what to **test** and preview; never decides production releases (D04). | MIT |
| **commitlint** (`conventional-changelog/commitlint`) | Conventional commits | Lints commit messages against conventions (`feat:`, `fix:`, `release:`). | **Recommend it:** optional repo commit check (D06 keeps Changesets as version driver, not commit messages). | MIT |
| **semantic-release** (`semantic-release/semantic-release`) | Release tooling | Fully automated commit-driven versioning and npm/GitHub publishing in CI. | **Do not adopt (D06):** removes explicit human/org release decision and relies on CI. Document why not chosen. | MIT |
| **release-please** (`googleapis/release-please`) | Release tooling | Commit-driven release PR bot popular for generated SDKs. | **Do not adopt (D06):** commit-message driven; Projects uses Changesets and explicit `release prepare`. | Apache-2.0 |
| **Keep a Changelog** (`olivierlacan/keep-a-changelog`) | Changelog generation | Standard human/developer changelog format (`Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`). | **Adopt format / read output:** `CHANGELOG.md` view and `guidance/release-notes.md` follow this exact schema. | MIT |
| **Renovate** (`renovatebot/renovate`) | Dependency updates | Automated dependency update PR bot with grouping, scheduling, and pin rules. | **Recommend it & read its PRs:** generate `renovate.json` via CLI (I26); link Renovate PRs to adoption Issues via `code_reconcile`. (Never embed server-side due to AGPL.) | AGPL-3.0 |
| **@manypkg/get-packages** (`Thinkmill/manypkg`) | Monorepo inspection | Fast workspace discovery and package consistency checks across pnpm/yarn/npm monorepos. | **Wrap / embed in CLI:** inspect workspace packages and detect invalid cross-workspace pins or `link:` leaks. | MIT |
| **dependency-cruiser** (`sverweij/dependency-cruiser`) | Dependency & split audit | Validates JS/TS import graphs against module boundary and deep-import rules. | **Wrap / read its output:** power `eight76 release status --audit-deps` (I27) and Phase 17 split-readiness `Verification` (I38). | MIT |
| **knip** (`webpro-nl/knip`) | Dependency & dead-export audit | Finds unused files, exports, and undeclared dependencies in TS/JS workspaces. | **Read its output:** identify undeclared internal dependencies and dead exports prior to splitting units out of the monorepo. | ISC |
| **cdxgen** (`CycloneDX/cdxgen`) | SBOM generation | Generates CycloneDX SBOMs directly from `pnpm-lock.yaml` and source trees without needing containers. | **Wrap optionally in CLI:** attach verified CycloneDX SBOM digests to `Release.artifact` (I44). | Apache-2.0 |
| **Syft** (`anchore/syft`) | SBOM generation | CLI tool for generating CycloneDX/SPDX SBOMs from directories, archives, and container images. | **Recommend / wrap optionally:** alternative SBOM producer for containerized or FastAPI (`Storage API`) services. | Apache-2.0 |
| **Sigstore / Cosign** (`sigstore/cosign`) | Provenance & signing | Keyless OIDC artifact signing and verification bundles for packages, tarballs, and containers. | **Wrap when CI works (D14):** complement sha256 provenance with verifiable OIDC bundles and copyable `cosign verify-blob` commands (I44). | Apache-2.0 |
| **git-filter-repo** (`newren/git-filter-repo`) | Monorepo splitting | Fast, safe Git history rewriting to extract directories into standalone repositories with a `commit-map`. | **Recommend & read output:** execute Stage 3/4 splits (D16) and feed `commit-map` into `eight76 release transfer-repo` (I40). | MIT / GPL-2.0-only |
| **splitsh-lite** (`splitsh/lite`) | Monorepo read-only mirrors | Splits monorepo subdirectories into fast read-only mirror branches/repos (`Symfony`/`Laravel` pattern). | **Recommend & wrap config:** maintain Stage 0 per-product AI mirrors before splitting repositories (D16, I38). | MIT |
| **Gatus** (`TwiN/gatus`) | Status pages & health checks | Developer-oriented automated health dashboard with HTTP/DNS checks and webhooks. | **Read webhooks / recommend it:** external uptime/status probe that can feed post-deploy `Verification`s or link beside `/changelog`. | Apache-2.0 |
| **Upptime** (`upptime/upptime`) | Status pages | GitHub-hosted uptime monitor and status page generator. | **Recommend it:** lightweight option for Community self-hosters wanting external status pages next to Projects' public changelog. | MIT |
| **OpenFeature** (`open-feature/spec`) | Feature flags | Vendor-neutral feature-flag specification and SDK standard. | **Adopt conventions:** standardize linked flag metadata (`key`, `expectedState`) on `ChangeEntry` without 876 becoming a flag server (I6). | Apache-2.0 |
| **Flagsmith** (`Flagsmith/flagsmith`) / **Unleash** (`Unleash/unleash`) | Feature flags | Open-source feature-flag management engines (`Flagsmith` BSD-3-Clause; `Unleash` server AGPL-3.0, SDKs Apache-2.0). | **Recommend / link:** external flag engines that Community self-hosters can link via I6 (note Flipt uses Fair Core License, source-available rather than OSI open source). | BSD-3-Clause / AGPL-3.0 |
| **oasdiff** (`oasdiff/oasdiff`) | API docs versioning | Compares OpenAPI specs to detect breaking changes and generate API changelogs. | **Wrap in docs collector:** detect breaking OpenAPI changes between released snapshots in `docs_collect_reference` (I35). | Apache-2.0 |
| **Docusaurus** (`facebook/docusaurus`) / **Fumadocs** (`fuma-nama/fumadocs`) | Docs versioning | Static documentation frameworks with versioned doc trees and MDX support. | **Adopt pattern / export target:** model per-release reference switching (I35) or serve as static-site consumers of Projects' public changelog/docs APIs. | MIT |
| **feed** (`jpmonette/feed`) | Changelog syndication | Generates standards-compliant RSS 2.0, Atom 1.0, and JSON Feed 1.0 streams in TypeScript/Node. | **Use in API:** generate `/whats-new` and `/changelog` feeds (I10, I48). | MIT |
| **jsdiff** (`kpdecker/jsdiff`) | Text diffing | Lightweight JavaScript unified and line/word text differ. | **Use in CLI & UI:** power `eight76 guidance diff` and the Shared rules visual diff modal (I28). | BSD-3-Clause |
| **cron-parser** (`harrisiirak/cron-parser`) | Release train schedules | Parses cron expressions and computes next/previous schedule timestamps. | **Use in API:** compute `nextTrainAt` for `ReleaseUnit`s with `releasePolicy: 'train'` (I3). | MIT |

---

## Part 4: Your top 10

Ranked in the order to build them first:

1. **I14. One-Command Rollback (Redeploy Previous Artifact)** — Makes D09's core promise ("rollback redeploys an immutable artifact, never rebuilds") real and safe on day one of production deploys.
2. **I1. Release Readiness Checklist (Derived, Configurable Gates)** — Replaces pre-release tab-hopping across Verification, Findings, Docs, and Standards with one clear answer for humans and `release_status`.
3. **I41. Execution-End Missing Changeset Check & `change_entry_create` MCP Tool** — Prevents the single most common workflow failure when AI agents finish a Run: forgetting to record a changeset for changed `ReleaseUnit` paths.
4. **I8. Diff-Verified Claim Guard on `release_notes_update`** — Mechanically enforces `guidance/release-notes.md` (no unverified claims, no leaked Issue keys, no "shipped" before a production deploy) before a person even reviews the draft.
5. **I21. Deduplicated Consumer Adoption Issues (Implementing D10)** — Turns D10's cross-Project SDK adoption story into a living, auto-closing Issue per consumer instead of spamming duplicate tickets on every patch.
6. **I22. Transitive Breaking-Change Blast-Radius Simulator** — Stops surprise outages by revealing every direct and transitive production consumer before a breaking `0.MINOR.0` release merges or prepares.
7. **I15. Post-Deploy Smoke Check & `Verification` Attachment** — Closes the gap between "the host finished uploading" and "the running app is healthy," wiring failed checks directly to `Deployment.verificationId` and rollback.
8. **I28. Side-by-Side Diff & `--propose-upstream` for `edited` Shared Rules** — Makes shared-rule governance collaborative instead of punitive when an engineer fixes a shared rule inside a repository.
9. **I42. Release-State Awareness in `guidance_resolve`** — Gives every AI agent immediate situational awareness of active candidates, freezes, and release rules the moment it enters a Project or repo.
10. **I46. "What Customers Received This Month" Cross-Product Ship Log** — Delivers immediate executive, support, and Cloud Client Portal value by turning structured `Deployment` + `public` notes into one honest, verified customer summary.

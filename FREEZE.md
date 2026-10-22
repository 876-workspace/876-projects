# Product Freeze

Status: Reactivated for standalone personal development on 2026-10-22
Frozen: 2026-10-20

## Current development

`876-workspace/876-projects` is the source of truth for Projects development going forward. Progressive Docs is the active implementation plan, tracked in [Linear](https://linear.app/efesto/project/876-projects-progressive-docs-8a26fa79b019). Feature work is authorized in this standalone repository. See the [reactivation audit](docs/projects/progressive-docs-reactivation.md) for verified source findings and outstanding execution prerequisites.

The October 2026 freeze and extraction record below remains historical evidence. Reactivation does not restore production automation, apply migrations, or change deployed services. The original monorepo remains focused on Invoice.

## October 2026 freeze record

Source repository: 876-workspace/876
Source commit: eba9ad6f69c6e3e2484984567236feed07653169
Source tag: portfolio-split-2026-10-20

Reason: portfolio consolidation around 876 Invoice.

At extraction this repository was preserved for historical reference, recovery, and possible future reactivation, with no active roadmap. That development freeze ended with the explicit reactivation above.

## Former architecture

Projects app, API, MCP, execution runtimes and AI branding, with product-owned documentation. Projects tracking remains paused; this migration did not use Projects MCP.

## Extracted paths

- `apps/projects`
- `apps/projects-api`
- `apps/projects-mcp`
- `packages/projects`
- `packages/projects-ui`
- `packages/agent-runtime`
- `packages/live-runtime`
- `packages/ai-branding`

## Additional preserved artifacts

- `.github/workflows/projects-migrations.yml`
- `HANDOFF-PR-877-DOCS-V2.md`
- `PR-877-DOCS-V2-REPAIR-PLAN.md`
- `PROJ-388-issue-markdown-rendering-components.md`
- `PROJ-388-issue-view.html`
- `docs/876-projects-phases.md`
- `docs/876-projects.md`
- `docs/architecture/022-876-projects.md`
- `docs/architecture/032-projects-development-execution-foundation.md`
- `docs/architecture/033-projects-rich-editor-engine.md`
- `docs/architecture/projects-delivery-lifecycle.md`
- `docs/architecture/projects-development-resume.md`
- `docs/architecture/projects-formal-github-issues.md`
- `docs/architecture/projects-guidance.md`
- `docs/architecture/projects-plan-workspace.md`
- `docs/architecture/projects-progressive-documentation.md`
- `docs/architecture/projects-runtime-retention.md`
- `docs/delivery/events-account-foundation/projects-issues.md`
- `docs/delivery/projects-mobile-ios-design/briefs/codex/2026-09-29-data-layer-and-format.md`
- `docs/delivery/projects-mobile-ios-design/briefs/sub-agent/2026-09-29-advisor-branch-sync.md`
- `docs/delivery/projects-mobile-ios-design/plan.md`
- `docs/delivery/projects-mobile-ios-design/projects-issues.md`
- `docs/projects/authorization-planes.md`
- `docs/projects/domain-model.md`
- `docs/projects/mcp-agent-guide.md`
- `docs/projects/modern-work-vocabulary/audit.md`
- `docs/projects/modern-work-vocabulary/baselines.md`
- `docs/projects/modern-work-vocabulary/decisions-o1-o4.md`
- `docs/projects/modern-work-vocabulary/release-notes.md`
- `docs/projects/modern-work-vocabulary/rollout-checklist.md`
- `docs/projects/modern-work-vocabulary/terminology.md`
- `docs/projects/pr-781-follow-up-implementation-plan.md`
- `mcp-guidance-rules-skills.md`
- `plans/2026-10-08-issue-page-redesign/plan.md`
- `plans/2026-10-11-projects-deframe-workspace/plan.md`
- `plans/2026-10-18-docs-v2-clean-break/plan.md`
- `plans/sep/16-projects-mobile/00-local-environment-preflight.md`
- `plans/sep/16-projects-mobile/01-react-native-expo-docs-and-ai-guardrails.md`
- `plans/sep/16-projects-mobile/02-single-branch-execution.md`
- `plans/sep/16-projects-mobile/HANDOFF-2026-09-17-reboot.md`
- `plans/sep/16-projects-mobile/README.md`
- `plans/sep/16-projects-mobile/local-muse-codex-plan.md`
- `plans/sep/16-projects-mobile/orchestrator-plan.md`
- `plans/sep/16-projects-mobile/plan.md`
- `plans/sep/16-projects-mobile/reports/codex-2026-09-17-mobile-implementation.md`
- `plans/sep/16-projects-mobile/reports/gpt-web/2026-09-16-foundation-reconnaissance.md`
- `projects-tracking-reliability-review-2026-10-16.md`
- `tests/ui/projects/public.spec.ts`

## Shared dependencies at freeze

See [FROZEN_DEPENDENCIES.md](FROZEN_DEPENDENCIES.md). No shared packages were published or vendored to make this snapshot runnable.

## Database ownership

Product-owned schema and migration files under `apps/projects-api/prisma/` are preserved. Core identity and Billing databases remain in the monorepo. Live provider, migration status and backup policy have not been verified.

No production data is included or changed by this extraction. Source migration files do not establish applied production schema status. Do not apply migrations or disable jobs as a side effect of freezing this code.

## Former deployments

Former projects application/service deployment configuration is preserved where it exists under the extracted paths. The monorepo deployment rule identifies Vercel as the current host. Live state is unverified.

Disposition: KEEP RUNNING pending live infrastructure inventory. Code freeze does not authorize deleting deployments, DNS, webhooks, queues, storage, databases, or customer data. Actions are disabled in this destination repository. No new deployment integration has been configured.

## Reactivation

Begin from this repository and reconcile shared dependencies against the then-current 876 platform. Do not assume `workspace:*` dependencies are still compatible. Recover omitted historical files from the immutable source tag. Do not restore live automation without reviewing its credentials, databases and deployment targets.

## Active source removal

Removed from the active monorepo through [PR #886](https://github.com/876-workspace/876/pull/886). Existing deployed versions remain online where present; no deployment or customer data was deleted.

## Supplemental preservation

`archive/console-integration` preserves Console Projects integration history. `archive/mobile-handoff` preserves the root Expo handoff and obsolete QR artifact with their two relevant commits; these point to the already separate mobile repository and must not be used to start current development. Main also preserves the shared host registry, credential inventory and ESLint outcome policy snapshots, plus the Projects vocabulary generator. These are recovery material, not active shared packages.

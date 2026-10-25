# Brief (Codex gpt-6.1-sol): typed briefs, research reports and workflow templates

Checkout: `/root/projects/876-projects`, branch `feat/research-workflow` (already checked
out, cut from `main`). Never commit, push, reset, stash or switch branches; the orchestrator
commits. Read `AGENTS.md` and follow its routing (api index first; frontend index for the UI
part). Track this in 876 Projects with your `876-projects` MCP: create one issue
"Typed briefs, research reports and workflow templates", establish your session on it,
keep its todos current and end the session when done.

## Why

Orchestrators already write Briefs (`briefs_create`/`briefs_get`/`brief_context`, the API at
`/delivery/runs/:runId/briefs`, model `Brief` in `prisma/schema/delivery.prisma`), and
workers file `ExecutionReport`s (`delivery.report-service.ts`, kinds in `sdk/src/delivery-*`,
role `researcher` exists). What is missing is a way to say *what kind* of work a brief asks
for and what its report must contain. Without it, research, design, plan, implementation and
review work all look alike, and research findings have no structured sources.

Today's real example: an orchestrator wrote `docs/delivery/live-view-v2/command-code-brief.md`
(a research directive) and a cheap delegate returned `harness-contracts.md` (findings with
cited URLs and **unverified** markers). That flow should live in 876 Projects, for any team
that wants it. It is **optional**: solo agents and teams without templates must work
exactly as they do today.

## Build

1. **Brief kind.** Add `kind` to `Brief`. Values: `research | design | plan | implementation
   | review | verification | other`, default `implementation` for existing rows. Use an additive
   Prisma migration in `prisma/migrations` (nullable column or default plus backfill-safe).
   **Do not apply it.** Thread it through the schemas, serializers, SDK types, `briefs_create`/
   `briefs_update`/`briefs_get`/`brief_context` and the API. The brief kind sets the expected
   report kind (research → `research`, and so on; extend `ExecutionReportKind` only if a value
   is missing). Map it to a `recommendedCapability`/role default where that already exists.
2. **Report contract per kind.** `brief_context` renders a kind-specific report contract.
   For research, the report must contain: findings; a **sources** list (url, title, claim,
   `verified: boolean`); an "unverified" section; and a recommendation. Store sources in
   the existing `ExecutionReport.artifactMetadata` (validated with zod, `artifactType:
   'research-sources'`). Add no new table. Validate on submit: reject malformed sources, but
   accept a research report with zero sources and mark it `unsourced` in the serializer.
3. **Workflow templates (optional).** Add a small static catalog, with no table:
   `research-only`, `research-then-implement` (research → plan → implementation → review), and
   `implement-review` (implementation → review). An orchestrator applies one to a Run through a
   new MCP tool `run_workflow_apply`, which creates draft Briefs of those kinds in order,
   linked by `predecessorBriefId`/`lineageKind`, with titles taken from the issue.
   Idempotent: re-applying the same template is a no-op. Never required.
4. **Sub-agent pull flow.** Make `brief_context` the documented entry point for a delegate:
   given a brief id, it returns the issue, comments, the brief, its predecessor's final report
   summary (so an implementer sees the research), and the report contract. Update the MCP tool
   descriptions and `docs/projects/mcp-agent-guide.md` (briefly) so an orchestrator passes
   *only the brief id* to a sub-agent.
5. **Promote to Docs.** Add an action (service + API + MCP tool `execution_report_promote`)
   that turns a final research/design report into a Docs page draft, using the existing Docs
   module and its publication path (read `docs/architecture/projects-progressive-documentation.md`).
   The page carries its sources section and links back to the report. Promoting twice updates
   the same page.
6. **UI: Run timeline.** On the Run page (`src/app/(app)/runs/[runId]/`), show briefs in
   order as a timeline: kind chip, title, status, and the Execution that took it (model mark +
   harness), then its report (kind, status, verified/unverified source counts, "Promote to
   Docs"). Reuse existing design-system components. Do not touch `src/features/agents/**`:
   another branch owns it.

## Constraints

- Billing and Core boundaries are unchanged. Enforce permissions at the server service.
- Keep it additive. No breaking SDK renames. Keep existing tools' behavior for briefs
  without a kind.
- Server-side business rules live in `src/server`; MCP and Next are adapters.

## Done when

- New or updated tests cover: kind default and round-trip; research source validation;
  template apply (order, lineage, idempotence); predecessor summary in `brief_context`;
  promote creates, then updates, one page; and the Run timeline render.
- `pnpm exec vitest run --config src/server/vitest.config.ts src/server/modules/delivery src/server/modules/docs`,
  `pnpm --filter @876/projects-mcp exec vitest run` and `pnpm exec vitest run "src/app/(app)/runs"` pass.
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p .` and `-p src/server/tsconfig.json`
  exit 0, run sequentially (the host has about 4 GB free). Judge by exit code.
- `pnpm exec prisma validate` passes. `grep -rn "eslint-disable"` over changed paths finds nothing new.
- Write `docs/delivery/research-workflow/codex-report.md`: files changed, migration name, decisions,
  test counts before/after, verification summary and gaps. Then exit.

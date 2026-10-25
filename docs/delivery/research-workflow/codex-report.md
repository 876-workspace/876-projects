# Typed briefs, research reports and workflow templates

Date: 2026-10-25  
Branch: `feat/research-workflow`  
Tracking: PROJ-31; Execution `agex_c2f142a214a1455d8addc174f6881993`

## Delivered

- Brief kinds round trip through persistence, service schemas, serializers, SDK, API and MCP. Existing rows and omitted kinds default to implementation.
- Brief kind supplies the default report kind; design, plan and other extend the existing report-kind catalog. Explicit report kind remains supported. Recommended capabilities use the existing researcher/implementer/reviewer/verifier vocabulary.
- Research report contracts describe Findings, Sources, Unverified and Recommendation. Zod validates HTTP(S) source URLs, nonempty titles and claims, and boolean verification assertions. Sources live in existing report artifact metadata with artifactType `research-sources`. Missing or empty sources are accepted and serialized as `sourcing: "unsourced"`; serializers provide verified/unverified counts.
- Optional static templates create draft Briefs in order with follow-up predecessor lineage and Issue-derived titles. Run locking and stable template keys make reapplication a no-op. No template table or mandatory workflow was added.
- Delegate entry point `brief_context` supplies Issue, comments, Brief, predecessor's latest final report summary and the kind-specific report contract. Markdown stays bounded to 12,000 characters. Tool descriptions and the agent guide tell orchestrators to pass only the Brief ID.
- Final research/design reports promote through service, API, SDK and MCP to one internal Docs page per report. Project hierarchy locking serializes promotion; repeat promotion patches that page's draft. Sources and a direct report backlink are retained. Publication uses existing authored Docs revisions and review.
- The Run's Briefs tab renders an ordered timeline with kind, title, status, execution model/harness attribution, report status and source counts, and an authorized Promote to Docs action. No files under `src/features/agents/**` were touched.

## Migration

`prisma/migrations/20261027130000_brief_kind/migration.sql`

Adds a non-null TEXT `kind` column with the implementation default and a CHECK constraint for the seven supported kinds. This is an additive, default/backfill-safe migration. **It was not applied.** Prisma client generation and schema validation were performed; no migration/deployment command was run.

## Decisions

- Defaults and additive SDK fields preserve existing template-free and solo flows.
- Template application is explicit; it stages drafts rather than dispatching workers or enforcing a workflow.
- Predecessor final reports are looked up within the same Tenant and Run.
- Research source verification is the submitting researcher's boolean assertion; Projects does not independently visit URLs.
- Only final research/design reports qualify for promotion. Draft pages remain internal and pass through existing Docs lint/revision/publication rules.
- Server routes retain scoped platform authentication and module entitlement enforcement; delegated worker credentials cannot invoke template application or promotion. Browser promotion checks delivery/documentation modules and Docs maintenance or project editing authority before calling the bounded client.
- Stable report-derived Docs keys avoid a new mapping column/table. Existing section and structure versions are used on repeat promotion.
- MCP report-kind validation now consumes the canonical SDK enum instead of maintaining another enum list.

## Tests before and after

| Scope | Before | After |
| --- | --- | --- |
| Delivery + Docs | 495 passed, 105 skipped; 34 passing files, 9 skipped | 512 passed, 105 skipped; 38 passing files, 9 skipped |
| MCP | 506 passed; 56 files | 509 passed; 57 files |
| Run routes | 4 passed; 2 files | 6 passed; 3 files |

Additional checks: 2 promotion API adapter tests passed (8 tests across 4 files when combined with Run routes); 7 module boundary tests passed.

New coverage includes default/round-trip kinds, research source rejection and counts, template order/lineage/idempotence/terminal locking, predecessor summary and comments, promotion eligibility and scoping, create-then-update Docs behavior, worker mutation denial, API authorization, MCP adapters/profile visibility and timeline rendering.

## Verification

All required brief commands passed on the final code:

- `pnpm exec vitest run --config src/server/vitest.config.ts src/server/modules/delivery src/server/modules/docs` — exit 0.
- `pnpm --filter @876/projects-mcp exec vitest run` — exit 0.
- `pnpm exec vitest run "src/app/(app)/runs"` — exit 0.
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p .` — exit 0.
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p src/server/tsconfig.json` — exit 0, run after the web typecheck completed.
- `pnpm exec prisma validate` — passed.
- No ESLint suppression directives were found across the 46 changed source/test/documentation/migration paths. No new suppressions were introduced.

Additional successful verification: SDK build, API build, MCP build, promotion API tests, module boundary tests, `pnpm check:instructions`, and `git diff --check`.

The initial web typecheck was killed during concurrent test/typecheck memory pressure; sequential reruns exited 0. Early concurrent MCP timeouts and stale compiled SDK output were resolved by rebuilding the SDK and rerunning the suites. Final results above are from inspected successful runs.

## Gaps

- The existing configuration skipped 105 database-dependent tests both before and after. The migration was deliberately not applied, and this task did not perform live database or browser end-to-end verification.
- Optional standalone `pnpm --filter @876/projects-mcp typecheck` exits 2 at the unchanged `mcp/src/tool-output.test.ts:32`: its intentionally non-conforming error fixture lacks the installed MCP SDK's required result fields. The file has no diff against HEAD. Required web/server typechecks, MCP tests and MCP build all pass.
- Tracking `docs_check` returned `internal/tool-error`. `docs_write` subsequently succeeded, publishing the source-anchored concept unit as a draft: `concept:projects/typed-brief-research-workflows`, page `dpg_931bbfbc465f4edb83498ad9e6bfd10b`.

No commits, pushes, branch changes, resets, stashes, deployments or migration application were performed. Existing untracked brief/planning files were preserved.

## Files changed

- `docs/projects/mcp-agent-guide.md`
- `mcp/src/handlers.delivery.test.ts`
- `mcp/src/schemas.ts`
- `mcp/src/server.test.ts`
- `mcp/src/tool-definitions.ts`
- `mcp/src/tool-policy.ts`
- `prisma/schema/delivery.prisma`
- `sdk/src/contracts.ts`
- `sdk/src/delivery-brief.ts`
- `sdk/src/delivery-provenance-types.ts`
- `sdk/src/index.ts`
- `sdk/src/resources/delivery.ts`
- `sdk/src/types.ts`
- `src/features/delivery/components/run-detail-data.tsx`
- `src/lib/client/delivery.ts`
- `src/server/modules/delivery/__tests__/delivery.report-http.test.ts`
- `src/server/modules/delivery/__tests__/delivery.report-service.test.ts`
- `src/server/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts`
- `src/server/modules/delivery/delivery.context-service.ts`
- `src/server/modules/delivery/delivery.controller.ts`
- `src/server/modules/delivery/delivery.plan-service.ts`
- `src/server/modules/delivery/delivery.report-repository.ts`
- `src/server/modules/delivery/delivery.report-service.ts`
- `src/server/modules/delivery/delivery.repository.ts`
- `src/server/modules/delivery/delivery.routes.ts`
- `src/server/modules/delivery/delivery.schemas.ts`
- `src/server/modules/delivery/delivery.serializers.ts`
- `src/server/modules/docs/docs.apply.repository.ts`
- `src/server/modules/docs/index.ts`
- `mcp/src/research-workflow-tools.test.ts`
- `mcp/src/research-workflow-tools.ts`
- `prisma/migrations/20261027130000_brief_kind/migration.sql`
- `sdk/src/brief-kind.ts`
- `src/app/(app)/runs/[runId]/timeline.test.tsx`
- `src/app/api/execution-reports/[reportId]/promote/route.test.ts`
- `src/app/api/execution-reports/[reportId]/promote/route.ts`
- `src/features/delivery/components/promote-report.tsx`
- `src/features/delivery/components/run-brief-timeline.tsx`
- `src/server/modules/delivery/__tests__/delivery.brief-context.test.ts`
- `src/server/modules/delivery/__tests__/delivery.report-promotion.test.ts`
- `src/server/modules/delivery/__tests__/delivery.workflow.test.ts`
- `src/server/modules/delivery/delivery.brief-policy.ts`
- `src/server/modules/delivery/delivery.report-promotion-service.ts`
- `src/server/modules/delivery/delivery.workflow-service.ts`
- `src/server/modules/docs/__tests__/docs.report-draft.test.ts`
- `src/server/modules/docs/docs.report-draft.ts`
- `docs/delivery/research-workflow/codex-report.md` (this report)


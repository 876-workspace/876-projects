# Phase 01 — Baseline and gap audit (both repos, read-only)

**Goal:** Confirm or correct findings G1-G10 in `plan.md` with evidence, and list actual gaps. No code changes.

## Do
1. In this repo, read: `sdk/src/types/guidance.ts`, `sdk/src/guidance/resolver.ts`, `apps/api/src/modules/guidance/guidance.service.ts` (`guidanceResolve`, `modelIdentity`, `modelGuidanceEnabled`, `modelGuidanceForExecution`), `delivery.context-service.ts` (`formatModelGuidance`, `getBriefContext`), `delivery.brief-snapshot.ts`, `mcp/src/guidance-tools.ts`, `GuidanceExposure` schema and its writers.
2. Verify specifically: (a) how `modelIdentity` derives developer for a gateway-served model (OpenRouter-style id); (b) whether `guidance_resolve` accepts `model`, `targets[]`, `channel` and what MCP exposes; (c) who writes `GuidanceExposure` and with which keys; (d) existing optimistic-concurrency on draft/publish (expected revision/version); (e) audit event content for publish/rollback/retire; (f) permission checks for authoring and the `modelGuidance` capability gate.
3. In `876-workspace/876` read: `apps/console/src/app/(app)/apps/[slug]/guidance/`, `apps/console/src/features/apps/guidance/`, `packages/projects-hosted/src/guidance-admin.ts`. Find the existing AI catalog read surface (SDK resource + operator-authorized endpoint) usable by Console; if none, name the minimum read-only addition.
4. Diff `sdk/src/types/guidance.ts` and `sdk/src/guidance/*` between the monorepo's pinned SDK commit (`e4a1e112`) and Community `main`; list contract differences relevant to the plan.

## Done when
`reports/01-baseline-and-gap-audit-report.md` has: confirmed/corrected gap table with file:line evidence, answers to 2(a-f), catalog read-surface answer, SDK diff verdict, and a proposed edit list per later phase. No duplicate service proposed.

# Public code names no private package, variable or service

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Decision

Outside `plans/`, tests and `CHANGELOG.md`, the public repository contains none of: `@876/projects-provider-876`, `API_876_SECRET_KEY`, `BILLING_API_URL`, `WORK_API_URL`, `STORAGE_API_URL`, `TIME_API_URL`, `OAUTH_ISSUER`, or a comparison of a provider selection with `'876'`. `scripts/check-private-boundary.mjs` enforces this in CI. `scripts/private-boundary-allowlist.json` lists permitted exceptions as `{ "path": string, "pattern": string, "issue": "PROJ-<n>", "reason": string }`; an entry without an Issue fails the check.

Initial allowlist: `mcp/src/**` and `cli/src/**` for `API_876_SECRET_KEY` (eight76 credentials; Issue filed at Phase 4), `apps/api/src/modules/delivery/delivery.plan-import-merge.ts` and `sdk/src/types.ts` for the plan-import `prefer: '876'` value (it names the 876 Projects server, not a provider), `sdk/src/shared/core/lib/apps-directory.ts` (`consumer: '876'`, a directory label).

`sdk/src/product/editions.ts` and its test are deleted: platform Decision D01 retired Community and Cloud editions.

## Consequences

A pull request that adds a private name fails CI unless it adds an allowlist entry with an Issue.

# Chunk 09a — Runtime capabilities contract and enforcement

Parent brief: `briefs/09-edition-capabilities-and-resume.md` — implement **§A only**.
Depends on: Phase 08 committed.

Files you own: `apps/api/src/providers/**` (capability only), the delivery capabilities endpoint, capture endpoint enforcement, `sdk/src/**` types/resources, MCP `runtime_capabilities_get` (text from `guidance/tools.md`), tests.

Done when: Community returns all capabilities off; a fake hosted provider can turn them on; capture uploads are rejected with `projects/capability-unavailable` when off.

Tests to run: touched API, SDK and MCP tests; MCP typecheck.
Report: `reports/09a-capabilities-report.md`

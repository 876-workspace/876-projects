# 876 Projects

Active standalone source of truth for personal development of 876 Projects, reactivated on 2026-10-22. The current roadmap is Progressive Docs: project-owned documentation that accumulates through learning and development without requiring GitHub.

Track implementation in [Linear](https://linear.app/efesto/project/876-projects-progressive-docs-8a26fa79b019). Start with the [reactivation audit](docs/projects/progressive-docs-reactivation.md) for implementation, verification and deployment evidence.

This repository was extracted from `876-workspace/876` during the October 2026 Invoice-first consolidation. [FREEZE.md](FREEZE.md) preserves that history. Projects development belongs here; the active monorepo continues to focus on 876 Invoice.

The extracted pnpm workspace and [shared dependencies](FROZEN_DEPENDENCIES.md) have been recovered locally. Use Node 22 and pnpm 11.3.0. The original Invoice monorepo is unchanged.

## Development

```sh
pnpm install --frozen-lockfile
pnpm --filter @876/projects-api generate
pnpm dev
```

Configure service credentials and application environment using the package READMEs. The API uses `PROJECTS_DATABASE_URL` for pooled queries and `PROJECTS_DIRECT_DATABASE_URL` for migrations. Keep credentials in ignored environment files. Local Docs needs no GitHub authentication.

`pnpm dev:mcp` starts the MCP runtime. Use `docs_check` with local paths for coverage, source-hash freshness and compact templates; its first profile is classified from manifests only. Publish up to eight source-anchored units with `docs_write`; identical payloads replay the original atomic publication. Repository writes default to disabled. Prepare and resume return a one-line Docs count summary.

Use `docs_document_area` with Project, topic and optional scope hints to learn a bounded area; `orientation: true` prepares the optional Start here pass. Prepare returns an area session; completion supplies that session and a stable batch ID to atomically publish up to eight pages. Repeating an identical completion returns its original result. Reconciliation and completion retain Docs impact without a mandatory extra Docs tool call.

`docs_collect_reference` collects a project-relative OpenAPI file or static 876 error registry. Authored error explanations use the separate `docs_annotate_error` tool with explicit code-derived, user-stated or inferred evidence. Collection does not apply annotations. Publication records immutable evidence for provider merge, clean local commit, completed Run or workspace observation. Navigation pages carry no software verification claim.

The extensible detector/collector architecture includes initial manifest, known contract-entry, OpenAPI and 876 error-registry support. Framework route extraction, Prisma semantics, broader TypeScript analysis and job/event adapters remain follow-ups. Progressive Docs is not yet production acceptance verified.

Run `pnpm test` and `pnpm typecheck` for the product packages. Persistence tests use the guarded isolated loopback Postgres database described by `apps/projects-api/vitest.docs-db.config.ts`; never point them at Supabase. Feature migrations and source changes remain local until deployed.

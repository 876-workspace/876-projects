# Progressive Docs reactivation audit

Date: 2026-10-22. Repository: `876-workspace/876-projects`.

[Linear project](https://linear.app/efesto/project/876-projects-progressive-docs-8a26fa79b019): milestones 0, 1, 2a, 2b, 3, 4, 5, 6 and 7; issues 876-1 through 876-9 follow the same dependency order. The supplied consolidated implementation plan governs scope. This document records the initial audit, local implementation and verification. Feature migrations and source changes have not been deployed to production.

## Ownership and invariants

Docs belongs to the Project and describes software. Sources, repositories, provider connections, contracts and observations supply evidence. None is a prerequisite for basic documentation. Preserve Plans as intended work, Delivery as implementation history and Docs as durable software truth.

Retain semantic entities, source bindings, authored/generated/hybrid ownership, drafts, optimistic section checks, structure versions, publication history, provenance and stale detection. `docs_context` and `docs_apply` remain compatible. Migration is additive; no structural-seed cleanup is authorized without inspecting actual data.

## Findings at reactivation, before implementation

| Area               | Existing owner                                                        | Finding                                                                                                                                                                                                                                                                                                       |
| ------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reader empty state | `apps/projects/src/features/docs/components/docs-data.tsx`            | Empty Docs renders repository seeding as the only maintainer action. It says to seed from a repository before documenting a concept.                                                                                                                                                                          |
| Seed UI            | `apps/projects/src/features/docs/components/software-seed-action.tsx` | Requires a linked repository ID and a structural root; creates entities and bindings, not pages. Keep structural maintenance separate from Reader onboarding.                                                                                                                                                 |
| Seed contract      | `packages/projects/src/types/software.ts`                             | `softwareSeedInputSchema.repositoryId` is required. Ordinary entity input has no repository requirement.                                                                                                                                                                                                      |
| Seed service       | `apps/projects-api/src/modules/software/software.seed.ts`             | Unconditionally checks linked repositories. Creates proposed stubs under an Application, keyed by root kind/path; reruns preserve existing entities.                                                                                                                                                          |
| Binding writes     | `apps/projects-api/src/modules/software/software.service.ts`          | Binding input supports nullable repository IDs, but path/symbol writes explicitly require a repository. Identity hashes use repository/kind/locator/symbol and are unique per tenant. Repository-less path identity must include Project or Source scope to avoid cross-project aliasing.                     |
| Agent context      | `apps/projects-mcp/src/docs-tools.ts`, API `docs.context.ts`          | Explicit `docs_context` and `docs_apply` exist. Context already accepts missing repository selection, resolves known changes and assembles entities/pages/obligations/fingerprints/drafts. Run context attempts provider refresh and treats non-provider paths as declarations.                               |
| Apply and content  | API `docs.apply.ts`, `docs.content-contracts.ts`                      | Existing patches, lint, conflict and generated ownership protections are the extension points. Business-rule profile/contracts are absent.                                                                                                                                                                    |
| Publication        | API `docs.revisions.ts`, `docs.merge.ts`                              | Draft publication takes a merge revision. Post-merge reconciliation promotes drafts through locked revision persistence and refreshes generated material. Run completion and accepted local commits need explicit boundaries and truthful provenance, not fabricated merge SHAs.                              |
| Reconciliation     | API `docs.reconcile.ts`                                               | Evaluates obligations, attestations, waivers, revisions and generated fingerprints. Completion may accept drafts; post-merge evaluation requires publication. Reuse these checks when adding boundaries.                                                                                                      |
| Local observation  | `apps/projects-mcp/src/project-identity-discovery.ts`                 | Local filesystem access already exists. Checks realpaths and root containment; opens four known manifest names with no-follow, bounds each to 64 KB and dependency lists to 200 names. Returns dependency names/language, not manifest bodies or environment values. Runtime availability remains unverified. |
| Archetypes         | `packages/projects/src/docs-archetypes.ts`                            | Already supports composition of multiple archetypes and deduplicated category groups. Capability work should extend this owner rather than introduce a parallel navigation engine.                                                                                                                            |
| Generators         | API `docs.generators.ts`, `packages/projects/src/doc-generators.ts`   | Structured snapshots, ownership validation, fingerprints and generator versions already exist. Unchanged snapshot/version skips refresh. Canonical snapshot JSON is persisted. Add local collectors ahead of these generators.                                                                                |
| Models             | `apps/projects-api/prisma/schema/software.prisma`, `docs.prisma`      | Entities/pages belong to Project; entities/pages have no repository field. `SoftwareBinding.repositoryId` is already nullable. RepositoryChange still requires a repository. Generated snapshots, section verification and revision/publication rows exist.                                                   |

## Slice 1 migration impact

Basic entity/page creation needs no repository column migration. The seed request contract and service gate need additive changes. Existing repository-bound seed key/hash behavior and linked-repository validation must remain compatible.

Do not merely hash `null` in place of a repository for local paths: identical paths in separate Projects within one tenant would share a binding. Decide Source/Project identity before adding repository-less path bindings; retain deterministic path validation and tenant guards. Provider-only RepositoryChange records can remain provider-owned while local observations use the new source model.

Do not rename, merge, archive or delete existing seeded entities during gate removal. Inspect counts, names, origin, bindings, pages, drafts and inbound references first. A read-only Supabase inventory of the configured organization found no structurally seeded entities: Projects has 0 entities/pages/drafts; Triage has 11 accepted agent-origin entities and 0 pages/drafts. No data cleanup was needed or performed.

## Standalone execution and database inventory

The standalone workspace now contains root pnpm tooling and the 20 missing shared packages restored from extraction commit `eba9ad6f69c6e3e2484984567236feed07653169`. The 1,458 recovered files match the pinned content; 75 document golden HTML files differ only by a trailing newline. There are no symlinks or workspace bridges to the original Invoice checkout. Recovery is tracked in [876-10](https://linear.app/efesto/issue/876-10/recover-standalone-pnpm-workspace-and-reconcile-shared-dependencies).

Local MCP builds, initializes over stdio and executes bounded workspace/registry collectors without provider authentication. The actual Projects registry yielded 256 static error codes. Read-only seeded-data inventory is recorded in [876-11](https://linear.app/efesto/issue/876-11/inspect-supabase-seeded-entities-docs-pages-and-drafts-read-only).

The supplied Supabase credential was rotated in Vercel Production and Preview for `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL`. The existing hosted source snapshot was redeployed and its API health check passed. No password is recorded in this repository. Feature migrations were applied only to isolated loopback Postgres, not Supabase.

## Implementation

- Reader Docs works without repositories or sources; manual page creation is available to maintainers.
- Repository-less path/symbol bindings use Project scope while existing repository identities remain compatible.
- Local source observations contain bounded manifest dependency names, package identity, top-level entries, Git metadata where available and no environment values.
- `docs_document_area` provides explicit bounded learning and optional orientation. Authored provenance, business-rule sections and independent learning drafts use existing publication/conflict machinery.
- Prepare/resume include relevant Docs. Existing reconciliation/completion payloads accumulate observations and authoritative collector snapshots. Durable impact surfaces maintenance guidance automatically; refactors and speculation do not publish authored changes. Completion re-collects only previously encountered reference entry points, preserves registry ownership, and accepts a local commit only after checking the revision again. Failed final collection prevents publication of the earlier snapshot while preserving implementation and retry state.
- Error catalogs combine deterministic registry facts, authored recovery annotations, stable anchors and removal history. Canonical OpenAPI powers native reference, download and a read-only Swagger Explorer with network requests disabled.
- Detectors and collectors are independently versioned. Capabilities compose existing archetypes; manual category choices win. Detectors suggest and never mutate the Software map.
- Reader metadata is lightweight; Maintain exposes sources, detector output and provenance. Code-grounded observations can mark sections possibly stale without rewriting historical provenance.
- Existing provider merge, rename and webhook reconciliation remains. Provider publication requires a collector observation at the merged revision; an older local snapshot cannot be relabeled with the merge SHA. The hosted integration registry cannot replace a Project's locally collected canonical API contract. A PR URL alone does not gate provider-free publication.

## External review corrections

PR #1's review identified publication truth and retry defects. The architecture is retained; the following corrections are tracked in 876-13:

- Publication has four boundaries: provider merge, clean local commit, actual completed Run and workspace observation. Run validation occurs in the publication transaction. Local commits require matching client-observed revision and clean scoped worktree evidence. Immutable evidence is copied into each revision; later source observations cannot rewrite it.
- Area prepare creates a scoped immutable session. Completion uses one bounded transaction for preflight, all drafts, all publications, entity depth and durable batch result. Identical batch retries return the original result; key reuse with changed content is rejected. Source drift downgrades publication and retains both observations.
- Reference collection and single-code annotation are separate operations. Annotation fingerprints exclude server timestamps, enabling identical stale retries. Explicit origin evidence is validated; trust and verification time are server-owned. Maintain supports marking annotations reviewed without changing their trust class. Committed annotations with failed reference refresh return structured needs-attention results.
- Catalog refresh locks and rereads current snapshots and annotations. Writers lock Project hierarchy before pages. Publication is compare-and-set and compatible duplicate publishers converge. Older snapshots cannot replace newer observations; removal history and checkpoint dedupe keys are bounded.
- Structural navigation carries no boundary or evidence. Reader labels use explicit validated evidence; incomplete legacy records show Unknown verification state. Migration audits clear unsupported historical boundary labels without deleting content.
- Source entry privacy, Python dependency observation, real imported HTTP status constants and conservative dependency capability confidence are covered by regression tests.

The extensible detector/collector architecture is implemented with initial manifest, contract-entry, OpenAPI and 876 error-registry support. It is not the complete framework-aware roadmap. Follow-ups 876-14 through 876-20 cover Next.js, Express, Fastify, Prisma, TypeScript public exports, jobs/queues/events and framework/route-registry OpenAPI adapters. The workspace restoration remains a separate prerequisite commit, allowing feature review without recovered-package noise.

## Verification before external review

Local evidence includes the existing Docs database regression suite, repository/source-free learning, canonical Late Fees hierarchy, section-preserving updates, concurrent learning conflicts, optimistic partial error annotations, error removal history, OpenAPI publication, no-impact completion, failed final collector verification, stale provenance, collector privacy and capability composition. Four additive migrations were applied to isolated loopback Postgres only. The isolated suite passes 44 tests.

| Suite                  | Passed | Skipped by default configuration |
| ---------------------- | -----: | -------------------------------: |
| API                    |  3,178 |                              216 |
| MCP                    |    643 |                                0 |
| SDK                    |  1,257 |                                0 |
| Frontend               |  2,568 |                                0 |
| Isolated Docs database |     44 |                                0 |

These suites pass 7,690 tests in total. Database tests are run separately with the guarded loopback configuration; the default API suite deliberately skips database-dependent cases. API, MCP, SDK and frontend type checks pass. API and MCP bundles build successfully. Frontend compilation, separate type checking and generation pass, including all 122 generated pages.

Actual read-only collector fixtures include the Projects registry (256 errors) and the Billing OpenAPI contract (624 operations; normalized snapshot approximately 3.05 MB). Neither collector executes source code. Source and snapshot boundaries exclude environment values and credentials.

Review corrections cover independent learning drafts, optimistic annotation versions and tenant ownership, fail-safe final observation persistence, source-revision rechecks, registry owner preservation, and provider publication truth. The original Invoice checkout remains clean. The implementation is prepared on a dedicated review branch.

On this constrained host, a monolithic Next build exhausted memory. Compilation succeeds using Next’s compile mode; type checking and generation run separately with their own memory budgets. No type-check gate is disabled. Existing Sentry instrumentation warnings remain. Added token cost is reported as unknown (`null`) when the harness supplies no usage evidence.

## Production boundary

The Vercel credential update and successful redeployment used the previously hosted API snapshot. Progressive Docs feature source and all seven feature migrations are not deployed to production. Production feature rollout and live learning verification against those features have not been performed; they are tracked in [876-12](https://linear.app/efesto/issue/876-12/progressive-docs-production-rollout-and-live-learning-verification). The original slice issues record the initial implementation, not completion of all future adapters or production acceptance. No existing seeded entities or documentation were deleted.

## Review verification

The guarded isolated database suite passes 64 tests, including publication truth, atomic rollback/replay, concurrent publishers, annotation convergence, snapshot ordering and a populated migration upgrade. The upgrade builds legacy repository-linked entities, authored/generated sections and revisions in a separate loopback database, applies feature migrations, verifies content preservation and clears an invalid legacy verification claim. This is a production-shaped fixture, not a copy of production data.

Read-only real-source collection covered the shared 876 Billing registry (171 codes, including imported HTTP status constants) and Billing OpenAPI (624 operations). Sanitized representative fixtures preserve real codes, security, path parameters and request/response schema references. The service wrapper registry delegates to shared definitions and is not claimed as a supported static collector input.

Current local review checks pass: all four product typechecks, API Docs 167 tests, MCP 652, SDK 1,260, frontend Docs 35 and isolated database 64. Prisma validation, migration diagnostic checks and the empty/upgrade runtime smoke pass. Runtime smoke uses the standalone PR base, because its extracted default monorepo commit does not exist here. Frontend CI generates route types before checking them.

GitHub Actions is enabled. The Progressive Docs workflow reproduces API/SDK/MCP/frontend typechecks and Docs tests, Prisma validation and guarded Postgres publication, concurrency, annotation, snapshot and populated migration tests on the PR head. GitHub refused to start the first verification job because recent account payments failed or the Actions spending limit needs increasing. This is an external merge-readiness blocker: account billing/limits must be corrected and checks rerun on the latest head. Local evidence does not establish a green PR.

Production acceptance remains separate: real area learning evaluated using Docs alone by a second AI, a real provider-free implementation Run, a refactor-only Run with zero authored changes/extra calls, real error refresh and canonical API reference/Explorer/download acceptance. No production feature-complete claim is made.

## Acceptance and delivery order

1. Reactivate and verify (876-1): preserve freeze history, restore execution prerequisites, audit the existing data.
2. Unblock Docs (876-2): repository/source-free empty state and entity/page workflows, optional seed association, regression coverage including legacy linked repositories.
3. Document this area (876-3): bounded local observation, topic/entity/alias/Docs search, minimal evidence-supported sections, provenance, business rules and truthful session-bound publication. Late Fees is the canonical fixture; production learning acceptance must use only resulting Docs.
4. Documentation Reflex (876-4): automatic relevant context in prepare/resume, bounded durable-change detection and checkpoints, local-commit publication. No-impact Runs add zero dedicated Docs round trips and zero authored modifications.
5. Error catalog (876-5): registry collector, hybrid catalog/annotations, stable code anchors, lifecycle history and coverage.
6. API documentation (876-6): canonical normalized OpenAPI snapshot, native reference, download, Explorer and cross-links; interactive calls require explicit configuration and runtime credentials.
7. Detectors/capabilities (876-7): generalize proven collectors into registries and composite categories. Suggestions carry confidence/evidence/version/trust; low confidence cannot silently establish navigation.
8. Orientation/reader polish (876-8): bounded top-level orientation, mature reading experience and separate Maintain diagnostics.
9. Provider strengthening (876-9): optional PR/files/renames/webhooks/merge evidence; no prerequisite for earlier workflows.

All collector snapshots are bounded, validated and redacted locally before upload. Never collect `.env` values, tokens, credentials, private keys or connection secrets. Trust distinguishes provider-verified, client-observed and agent-attested evidence; authored provenance distinguishes code-derived, user-stated, agent-inferred and generated content.

Acceptance scenarios cover no GitHub, first/repeated Late Fees encounters, error/API changes, refactors, no Git, optional GitHub, learning, secrets and call budget. Preserve conflict, ownership, version, purity, waiver/blocker and tenant regressions. Observe pages/sections per Run, reflex activations, no-change attestations, refactor noise, rejected/low-confidence suggestions, generated refreshes, collector latency, added calls/tokens and staleness. Reconciliation failures preserve implementation and record Docs needs attention for retry.

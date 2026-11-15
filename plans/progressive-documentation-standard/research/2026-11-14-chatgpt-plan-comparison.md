# Comparison: the ChatGPT plan "876 Projects — Documentation Experience & Publishing System" and this plan

The owner pasted a plan written by ChatGPT (Codex) on 2026-11-14, prepared from the same PROJ export (PROJ-187) and `main` at `b976a6ce`, and asked for it to be compared with this plan and this plan updated where it is better. This file records each of its points, what this plan already did, and what changed. Decisions win over this file.

## Adopted (this plan changed)

| ChatGPT point | Change here |
| ------------- | ----------- |
| A guide can span several features or products; navigation must not force one page per software node; "Getting started" and "Self-host & operate" are reader tasks that cross products | D27 revised: pages bound to the anchor Application, or to no entity, are the **Project's own pages** with the same doc sets, shown first on the Project block ("Start here": the Project's Overview and Get started). Hand-written pages keep their `parentPageId` tree and order. Cross-product guides (self-hosting) live there under a Product Area. Related entities stay as page links (`DocsPageLink`), not a second placement |
| Stripe's API reference opens with Introduction, Authentication and Errors before the resources | D28 revised: every API reference set starts with a `Basics` group: Introduction and Authentication generated from the OpenAPI document (`info`, `servers`, `securitySchemes`, scopes), and Errors from the error catalog |
| Client library selector; "Copy for LLM" and "View as Markdown" | D28 revised: the code panel shows language tabs when an operation has examples in more than one language (curl, TypeScript), and remembers the choice per viewer. D32 revised: every page has `Copy as Markdown` and `View as Markdown` |
| Provenance, sources, review metadata and the "Why it is this way" panel belong in an expandable details area, not in the reading flow; never show `{}`, raw provenance or "unreviewed" badges to readers | D32 revised: sources, revisions, publication evidence and the Why panel move into a collapsed `About this page` block at the end; the footer labels "Observed in workspace · Not committed" and "Orientation — unreviewed" leave the reader. The trust line (D15) stays at the top |
| Approval locked by the organization cannot be relaxed by a narrower scope; agents cannot approve; search indexes only published content | D29 revised: the organization can lock `docs.approval` with the existing preference lock; no personal scope; search is rebuilt only on publish, so content awaiting approval is never searchable |
| Flag placeholder and change-note prose ("See fields", "as before", "this phase", one-line quickstarts) under a configurable policy, without rigid word counts | New D34: `docs_write` returns a warning per section that is a placeholder or reads as a change note; the page is saved; under depth `extensive` a placeholder in a required field counts as missing (D07) |
| Preserve page identity and history; aliases for merged pages; old `unit-…` URLs resolve or show a tombstone; a migration manifest; a backup before migration | New D35: archive, never delete; folding a page into another leaves a `DocsAlias`; an archived page's URL shows a tombstone with a link to its replacement; Phase 17 writes a migration manifest; the PROJ-187 export is the pre-migration snapshot |
| Baseline audit: compare the deployed SHA with `main` and Cloud's pinned Community SHA before claiming what is live | Runbook Phase 0 step added: record the deployed revision of the Projects app and API, `main`, and Cloud's pin |
| Teamspaces are not edition boundaries | D30 revised: stated; teamspaces are untouched by this plan |
| Content describes supported behaviour now; plans, reports and decisions are evidence, linked not copied | Already the guide text (`agent-text.md` §14); D34 now checks it on write |
| A fresh reader completes a documented workflow; missing topics (members and roles, extensions, security boundaries, upgrade, backup and restore) | Phase 11a: a Start here set (Project overview, first-project quickstart, self-hosting guide with upgrade and backup), a members and roles page, an extension how-to, a security model page; done only when a fresh agent with no repository context followed the first-project and MCP quickstarts |

## Already in this plan (no change)

| ChatGPT point | Where here |
| ------------- | ---------- |
| Build on Progressive Docs, no second engine, no second preference or permission system | Every brief reuses the existing modules; D29 uses the preference catalog |
| Readers see documentation; coverage moves to Maintain with accurate labels | D31, Phase 15 |
| Publication, approval, completeness, freshness and visibility are separate | D29 (approval vs verification), D07 (completeness), D15 (trust), D02 (definitions); readiness has four states |
| Approval off by default; organizations can require it; no false "reviewed" claim | D29 |
| The run-completion documentation gate is a separate axis from approval | D08 and D29 |
| Generated reference keeps authored prose; idempotent refresh | D09; Phases 6a, 6b, 19 |
| API, SDK and MCP reference from real contracts | D28, Phases 16a, 6a, 19 |
| Community owns the docs engine; Cloud content is written from the monorepo | D30, Phase 11b |
| Small UI behaviours fold into coherent feature guides | Phase 11a (Issue timeline and Remind me into the Issues feature pages) |
| Resolve the D19/D21 delegation contradiction from the code | Phase 17 archives the progress note; Phase 11a writes one current account |

## Not adopted, and why

| ChatGPT point | Why not |
| ------------- | ------- |
| Reader navigation by organization-configured task areas (Getting started, Plan work, Execute work, Connect tools, Self-host, Developer reference, Architecture) instead of products | The owner chose products with the same tabs, like Stripe (2026-11-14). Task areas survive as Product Areas inside Guides and Knowledge base, and as the Project's own pages (D27 revised) |
| Nine `documentation.*` preferences (`standard`, `approvalPolicy` with `optional`, `autoPublish`, `completenessPolicy`, `technicalGate`, `defaultVisibility`, `readerPreset`, `navigationPreset`, `exampleValidation`) | The decided `docs.depth`, `docs.gate` and `docs.approval` cover depth, blocking and approval. `optional` approval and a separate `autoPublish` add states nobody asked for. Reader and navigation presets are customization the owner did not request. Revisit when a second organization asks |
| Publish automatically only at the merge or release boundary | The owner asked that written docs not wait. Merge reconciliation does not run for PROJ today (Phase 18 fixes it). The trust line already says "Not yet checked against the code" for unmerged work. Filed as a follow-up option (`docs.publishAt: merge`) |
| Release applicability on publications (published for release X, merged but not deployed) | Needs release records that 876 does not keep for Projects yet. Follow-up Issue |
| Per-page edition classification against `EDITION_FEATURES` and edition-aware retrieval across list, search, export, sitemap and MCP | All four Projects are in one organization and every read is already limited by Project access. Nothing is published publicly (out of scope, §9). Revisit with customer-visible documentation |
| Live view as an "Agent execution / Live view" article | `AGENTS.md`: retired Live views must not return as a parallel model. The page is archived (D30) |
| The Claude installer and Antigravity pages under "Integrations / Internal operations" | The Claude installer is 876's own tooling (D30: not Docs pages). Antigravity is a CLI feature and becomes a CLI how-to (Phase 11a) |
| Version selector | Versioned documentation for Packages is already a follow-up (D24). Only one version exists |
| Ask AI on the docs page | A model on the server is out of scope (§9). `View as Markdown` gives agents and other assistants the page |
| Reader analytics (search success, zero-result rate, guide completion) | Not needed to judge the first result: the owner reads PROJ end to end (11a). Follow-up Issue |
| 876 Projects records as the source of truth, repository plan files optional | The owner's standard is the opposite order: plans are written in `plans/<slug>/` and then uploaded to 876 (definitions plan D10) |
| `documentation.*` key names | `docs.*` is already decided (D06, D08) |
| A thirteen-phase sequence starting with a blocking audit and an architecture phase | The architecture is decided (D01–D35). The audit is the orchestrator's Phase 0 plus each brief's "Confirm first"; visible fixes ship first (D33) |

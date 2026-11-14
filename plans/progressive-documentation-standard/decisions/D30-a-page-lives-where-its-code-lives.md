---
id: D30
status: accepted
date: 2026-11-14
---

# D30: A page lives in the Project of the repository that holds its code

## Context

The owner, 2026-11-14: "are we separating out docs that belong to Projects Cloud from docs that belong to Projects Community, because most of the docs I see here are not in Projects Community?" Then: "For Cloud in the 876 monorepo, and this standalone repo for Projects Community."

876 already has one Project per product: `PROJ` (Projects Community, repository `876-workspace/876-projects`), `CLOUD` (Projects Cloud, built in the 876 monorepo from a pinned Community revision plus `packages/projects-hosted`), `INV`, `CONS`. Edition placement of features is recorded in `docs/architecture/editions-feature-map.md`.

PROJ's 26 written pages mix four things:

| Kind of content | PROJ pages |
| --------------- | ---------- |
| The Community product | Community sign-in with OIDC; OpenID Connect identity provider; Sign-in methods and OIDC sign-in endpoints; S3-compatible object storage; Projects MCP server; MCP live guidance and tool-failure help; Orchestrator planning tools; GET guidance version; guidance.version; Guidance publication version and audit attribution; Delegated execution and Run dispatch; Delegated scope and access requests; Delegation token issuance; Organization agent routing; Typed Brief research workflows; Worker execution task links; Agent execution assignment and runtime display; Issue overview timeline; Issue Remind me action; Antigravity (agy) harness integration |
| The extension points Cloud plugs into (Community code, used only by a hosted build) | POST extension job and extension router mounts; registerExtensionResources and client.extensions; the operator part of Guidance admin permissions and attribution |
| 876's own development tooling, not the product | Claude Code orchestration permissions installer |
| Retired or superseded | Live view v2 presence (AGENTS.md: retired Live views must not return); Delegation implementation in progress |

Nine of the 26 pages cite source paths that no longer exist since the move to `apps/api` (`src/server/…`, `prisma/…`).

## Decision

- **A page is written into the Project of the repository whose code it describes.** Agents working in `876-projects` write to `PROJ`. Agents working in the 876 monorepo write Projects Cloud pages to `CLOUD`, Invoice pages to `INV` and Console pages to `CONS`.
- A feature that both editions ship is documented once, in `PROJ`. A `CLOUD` page that depends on it links to it with a cross-Project relation (definitions plan D07) instead of repeating it.
- Cloud-only features (876 identity, Billing, Storage, Work and Time providers; Time Tracking, Project Finance, Client Portal; Console administration including Server Guidance; Labs; hosted deployment) are documented in `CLOUD`, from the monorepo.
- Extension points stay in `PROJ`, in the product that defines them, because their code is there. What Cloud registers through them is documented in `CLOUD`.
- A repository's own development tooling (agent permission installers, harness setup for 876's own workers, release scripts) is not product documentation. It stays in the repository's README files and is not written as Docs pages.
- Retired features are archived, not rewritten.
- The guide `projects/progressive-docs` states the rule for agents (text in `guidance/agent-text.md` §14).
- Readers see a Project's pages only with access to that Project; every docs read, search, related link and MCP read is already limited that way. Nothing in this plan publishes docs outside the organization, so no edition-aware retrieval is added. Docs teamspaces are organizational spaces, not edition boundaries, and this plan does not change them.
- Placement is audited by the feature a page explains, not by the folder its unit key names (Phase 17's table).
- No edition badge is stored or shown on pages. The Project a page lives in already says which edition it belongs to, and the Docs hub shows Projects Community and Projects Cloud as separate blocks.

## Why

The repository is where the code and the agent's context are; a page written from there can cite its sources and be checked against them. One home per fact avoids two copies of a shared feature drifting apart.

## Rejected

- A per-page edition badge from `EDITION_FEATURES`: nothing maps a page or entity to an edition feature key, and keeping such a map is a second classification. Revisit with customer-facing documentation (out of scope, §9).
- Documenting Cloud-only features in `PROJ` with a "Cloud only" label: their code is not in this repository, so the pages could never cite or check their sources.

# Phase 11a: Adoption on PROJ

Orchestrator brief. The orchestrator performs steps 1–4 and 6–8 and launches one documentation worker per Brief in step 5. No product code changes. Parent: `11-adoption.md`.

## Goal

PROJ's Docs explains Projects Community to someone who does not read its code: each of its five products has an overview, a Get started page, the guides a first-time user, a self-hoster and an agent integrator need, a Knowledge base of its features and rules, and its reference; every page stands alone and starts in plain words. The owner reads the MCP server and the Projects API reference end to end and records his verdict. Proven by the adoption report.

## Preconditions

- Phases 1–4 merged (definitions, templates with field levels and the four new kinds, `docs.depth`, required fields).
- Wave 0 merged and deployed: Phases 14, 15, 16a–16c; Phase 17 done.
- Phase 7c not required: Briefs use kind `other` until the kind `documentation` exists.

## Decisions that apply

- **D33**: "11a documents PROJ at depth `extensive`, from this repository, as soon as Phases 1–4 and Wave 0 are merged. It uses ordinary Briefs until Phase 7c adds the `documentation` kind… The first areas the owner reads are PROJ's: the MCP server, the Projects API reference, and the Projects web app's Issues and Plans areas."
- **D30**: PROJ holds Community product documentation only; shared features once; no internal tooling; Cloud content goes to `CLOUD` (Phase 11b).
- **D27**: pages are placed by entity; the doc set follows from the kind.
- **D05**, **D22**: plain words first; a feature page names its rules and links to how it is built.
- **D10**: the first map's overview pages are written from manifests, READMEs, route lists and navigation only.
- **D34**: every page describes the software as it is now; `docs_write` warnings are fixed before the review in step 6.
- **D35**: folding a page into another leaves an alias and archives it; every rewrite keeps the page's id and key; the report has a migration manifest.

## Steps

1. **Settings.** For 876's organization, `docs.depth` = `extensive`; `docs.approval` stays unset (off). `docs.gate` stays as Phase 5 leaves it until 11b.
2. **Product Areas.** For the Projects web app and the Projects API, create Product Areas from the module catalog the definitions plan's Phase 3 reads (`docs_init` with this repository's catalog): at least Issues, Plans and delivery, Docs, Guidance, Sign-in and access, Storage. Re-parent Phase 17's entities under the matching area.
3. **Gaps.** For each product, list the pages owed at `extensive` (until Phase 7b exists, use `docs_check` over the product's bound paths and the `DOCS_INTERFACE_KINDS` row of its container type). Record the list per product in the report.
4. **Briefs**, one per product area or product, at most twenty pages each, in this order:

   | Brief | Product | Pages to publish, at least |
   | ----- | ------- | -------------------------- |
   | Start here | the Project (bound to the anchor or its `self-hosting` area) | the Project overview "What Projects Community is" (who uses it, its five products, how they fit, where to start); quickstart "Your first project and issue" (from a fresh install or a fresh workspace to an Issue on a board, with what you see); guide "Self-host Projects Community" (install, configure, sign in, store files, upgrade, back up and restore), linking the OIDC and S3 how-tos |
   | MCP server | MCP server | overview; quickstart "Connect an agent to Projects" (install, configure, first successful call, what you see); how-to "Delegate work to another agent"; features for live guidance, sessions and Runs, planning tools; rewrite of the existing three pages |
   | Projects API: reference purpose | Projects API | `purpose` and `examples` on the generated reference's resources (Issues, Projects, Goals, time entries, webhooks); rewrite of the five endpoint and data-model pages as standalone contracts (no "as before", full request and response shapes) |
   | Projects API: delivery | Projects API | features and business rules for delegation, scope and access requests, token issuance, agent routing, typed Briefs; one current account replacing the Delegation pages Phase 17 archived, written from the current code, not from either old page |
   | Extending Projects | Projects API, Projects SDK | how-to "Add a private API router and SDK resource" from a hosted distribution's point of view (registration, mounting, typed use, failure), linking the extension endpoint and `registerExtensionResources` reference; a `concept` page for the security model: what enforces identity, scope, delegation and operator authority, and where |
   | Projects web app: Issues and Plans | Projects web app | overview; features of the Issues and Plans areas, folding the Issue timeline and Remind me pages into the Issues feature pages (each folded page leaves an alias, D35); ui-surface pages for the Issue and Plan screens; a members and roles page (`permissions`) |
   | Self-hosting | Projects API and web app | how-to "Sign in with your own identity provider (OIDC)" and "Store files in S3-compatible storage", each with a complete configuration example, a check that it works, and recovery; rewrite of the four sign-in and storage pages |
   | Projects SDK and CLI | Projects SDK, eight76 CLI | SDK overview with client setup, authentication and error handling; quickstart; CLI overview and the `setup`, `delegate`, `daemon` commands; rewrite of the two SDK pages and the Antigravity page as a CLI how-to |

   Each Brief states: the Project is `PROJ` and only `PROJ`; pages stand alone (guide text `## Where a page appears`); every example is one the worker ran, or it is marked unconfirmed; `docs_write` warnings (D34) are fixed before reporting.
5. **Launch** one documentation worker per Brief (`gemini-3.8-flash-high`), at most two at a time.
6. **Review every published page** in the reader, not the report. Send back, as one continuation of the same Brief, each page that: does not start in plain words; uses "as before", "this phase", "unchanged by this change" or a PR number; states something it could not confirm as a fact; lacks a field `extensive` requires; shows an empty block; or is not placed under its product.
7. **The owner reads** the MCP server from its overview through Get started and its Knowledge base, then "API reference · Projects API". Record in the report, in his words, what he now understands and what is still unclear. Each unclear point becomes a page to fix (a continuation Brief) or a change to the standard (a new decision file).

## What the report records

`plans/progressive-documentation-standard/reports/11a-adoption-proj-report.md`: the migration manifest (D35) for every page folded, rewritten or added; the gaps per product before and after; pages published per Brief, how many were sent back and why; the cost of each Brief (model, duration, usage where 876 recorded it) and the average per page; the owner's verdict; changes to the standard adoption showed are needed.

## Done when

PROJ's Start here has an overview, a first-project quickstart and the self-hosting guide; every PROJ product has Overview, Get started and Knowledge base pages and its reference; no PROJ page cites a deleted path or returns a `docs_write` warning; a newcomer (a fresh agent with no repository context) followed the first-project quickstart and the MCP quickstart and recorded the result; the owner's verdict is recorded.

---
id: D27
status: accepted
date: 2026-11-14
amends: D01
---

# D27: Docs is a catalog of products and their doc sets, laid out like Stripe's

## Context

The owner, 2026-11-14, after reading PROJ's Docs: "I specifically asked for documentation to reflect Stripe style standard documentation." "When you click on docs … you will have projects API reference. And then when you click and open into it, you'll get the Stripe style API reference … you're analyzing an application and breaking it down … looking at the different areas in which you can document, and then you present that documentation." Asked what to call the second kind of documentation beside API reference: "knowledge base". He chose (same day) a **Knowledge base tab on every product**, an **organization-level Docs hub** with each Project's Docs tab opening its products, and **visible fixes first**.

What PROJ's Docs shows today (`src/app/(app)/projects/[projectId]/docs/page.tsx`, `src/features/docs/components/docs-data.tsx`):

- the top of the page is a status table ("All units & obligations · Current 0 · Needs update 0 · Missing 5 · Under review 26");
- the left menu is the repository's folders: five empty root pages titled `.`, `cli`, `mcp`, `projects`, `sdk` ("Documentation for ."), then groups named `./guidance`, `./http`, `./scripts/claude`, `mcp/@876`, `sdk/extensions`, from the unit-key container fallback in `groupUnitPagesForNav` (`src/features/docs/docs-units.ts`);
- below the status table, a heading "Documentation" printed when no `docs-home` page exists (`docs-data.tsx` line 98).

PROJ's Software map has 26 entities, one per page, with no Application, Service or Package and no parents, so nothing can say which product a page belongs to.

D01 rejected layers and categories because a reader would have to learn them. Stripe's documentation does group pages: a home that lists products, and inside each product the same few kinds of documentation (guides and an API reference). Those few names are familiar, not a classification to learn.

## Decision

### Products

- A **product** is an Application, Service or Package entity in a Project's Software map, directly under the Project's anchor Application (the Application with no parent that the structural seed creates). A Project whose anchor has no such children has one product: the anchor.
- A page belongs to the product found by walking up from the page's entity through its parents to the first entity of kind `application`, `service` or `package`.
- **The Project's own pages.** A page bound to an anchor Application, or to an entity under the anchor that is not under a product (such as a Product Area for self-hosting), or to no entity at all, belongs to the Project itself. The Project has the same doc sets as a product, shown first on its block as **Start here**: the Project's Overview, Get started and cross-product Guides. This is where an introduction to the whole Project, a first-project quickstart and guides that span products (self-hosting, connecting an agent end to end) live.
- **Hand-written pages keep their tree.** A page with no unit kind (written in the editor, not by `docs_write`) is placed in Guides of its product or of the Project, keeps its `parentPageId` tree and `navigationOrder`, and its children stay under it. Existing `categoryGroups` order the top-level hand-written pages within that set. No second page tree is added.
- **One home, related elsewhere.** A page has one placement (from its primary entity). Other entities it explains are related links (`DocsPageLink`), shown under the page as "Related" and in the related product's menu only as links, never as a second copy.
- A product's overview is the `overview` page bound to the product entity or to one of its direct children; the first by navigation order wins. The Project's overview is the `overview` page bound to the anchor, or the authored `docs-home` page when there is none.

### Doc sets

Every product shows the same doc sets, in this order, each only when it has at least one page a reader can see. A page's doc set comes from its page kind alone:

| Doc set | Key | Page kinds | Grouped by |
| ------- | --- | ---------- | ---------- |
| Overview | `overview` | `overview`, `architecture` | — |
| Get started | `get-started` | `quickstart` | — |
| Guides | `guides` | `how-to`, `runbook` | Product Area |
| Knowledge base | `knowledge-base` | `feature`, `workflow`, `business-rule`, `concept`, `permissions`, `ui-surface`, `integration`, `decision` | Product Area |
| API reference | `api-reference` | `endpoint`, `event`, `data-model`, `error`, and generated `openapi` and `error-catalog` sections | API resource (D28) |
| SDK reference | `sdk-reference` | `sdk-resource`, `sdk-method`, `symbol` | SDK resource (D28) |
| CLI reference | `cli-reference` | `cli-command` | first word of the command |
| MCP tools | `mcp-tools` | generated `mcp-tool-registry` sections (Phase 19) | tool group |
| Configuration | `configuration` | `config` | — |
| Metrics and reports | `metrics` | `metric`, `analytics-report` | owner |
| Changelog | `changelog` | the generated What changed view (D13, Phase 9b) | — |
| For maintainers | `internals` | `module`, `component` | Subsystem |

- "Grouped by" is the left menu inside a doc set. A page with no entity of the grouping kind above it goes in a group titled `General`.
- The table is exported from the SDK as `DOCS_SETS` and is the only place a page kind is mapped to a doc set.
- Page kinds stay an authoring concept (D01): a reader sees the doc set, never the kind.

### Where it is shown

- **Docs hub** (`/docs`, a sidebar entry under Plan): one block per Project the reader can read and that has at least one visible page. Each block shows the Project's name and description, a **Start here** row (the Project's own Overview, Get started and Guides, when they have pages), a card per product (name, one-line summary, its doc sets as links), and a **Reference** row with one card per reference doc set across its products, titled with the doc set and subtitled with the product ("API reference · Projects API"). Clicking a card opens that doc set.
- **Project page** (`/projects/[projectId]/docs/sets/[setKey]`): the Project's own doc sets, laid out like a product's.
- **Project Docs tab** (`/projects/[projectId]/docs`): the same block for one Project, with the search box.
- **Product page** (`/projects/[projectId]/docs/products/[productKey]`): the product's name and summary, a tab bar of its doc sets, and its overview page rendered in place.
- **Doc set page** (`/projects/[projectId]/docs/products/[productKey]/[setKey]`): the tab bar, the doc set's left menu, and a landing list of its groups with each page's title and summary.
- **Page** (`/projects/[projectId]/docs/[...key]`, unchanged URL): the breadcrumb Docs ▸ Project ▸ product ▸ doc set, the tab bar, the doc set's left menu with the page selected, the page, and the table of contents or code panel.
- The System map (D12, Phase 9a) is added to the top of the Docs hub; it is not a separate entry.

## Why

A reader who opens Docs wants a product, then the kind of answer: how to start, how to do something, how something works, or the exact contract. Five familiar tab names answer that without teaching a classification. The doc set is computed from the page kind, so agents keep writing the same pages and nothing is filed by hand.

## Rejected

- Keeping D01's single tree: it is what PROJ shows today, and it reads as the repository's folders.
- Doc sets chosen per page by the author: a second classification to keep correct; the kind already decides it.
- One Docs home per Project only: the owner chose the organization hub, which is where Stripe's documentation starts.
- A separate documentation site: the reader already has the trust line, Decisions and coverage one link away (D25).

## Amends

D01. Its "no layers" holds for authoring (agents still choose page kinds, not doc sets, and nothing stores a doc set). Its navigation part is replaced: readers navigate products and doc sets, not the raw Software map tree.

## Revisions

- 2026-11-14, after comparing with the ChatGPT plan (`research/2026-11-14-chatgpt-plan-comparison.md`): pages bound to the anchor or to no entity are no longer "Not placed"; they are the Project's own pages with a "Start here" row; hand-written pages keep their tree; related entities are links, not a second placement. Reason: guides that span products and pages written in the editor had no home, and readers would have lost them.

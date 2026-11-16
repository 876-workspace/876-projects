---
id: D03
status: proposed
date: 2026-11-16
amends: PD-D27, PD-D25
---

# D03: Docs open in a reader mode with one header; references get their own three-pane layout

## Context

The owner's screenshots of `…/docs/sets/api-reference` and a page detail show, top to bottom:

1. the app breadcrumb "Projects › Projects Community";
2. the Project tabs (Overview, Work, Plan, Context, Runs, Decisions, Verification, Docs, Time);
3. a second breadcrumb "Docs ▸ Projects Community ▸ API reference";
4. an H1 "Projects Community" with the project's work-tracking description ("Standalone, open-source 876 Projects: restructure into one app … Plan: docs/architecture/standalone-plan.md in 876-workspace/876-projects.");
5. the doc-set tabs (Overview, Guides, Knowledge base, API reference, SDK reference, CLI reference, For maintainers).

Only then does the API reference start. The owner: "two layers of bread crumbs so unnecessary", "we need to get rid of those tabs when you click on an API reference", "the projects Community should be at the top but it shouldn't have the description there".

## Decision

- **Reader mode.** Every docs reader route (doc set, product set, page detail, generated views) renders without the Project tabs and without the app breadcrumb. It has one compact header:
  - left: `Docs` (link to the Project's Docs home) / `<Project or product name>` / `<doc set>`, in a single line;
  - right: Search docs, and for people with `docs.maintain` a `Maintain` link;
  - a doc-set switcher, a compact menu button labelled with the current set (for example "API reference ▾"), replaces the full-width tab row.
- **The Project's Docs home** (`/projects/:id/docs`) and the organization hub (`/docs`) keep the normal Project frame, because they are where a reader arrives from the Project. They show the Project's name and a **docs summary** (D05), not the work-tracking `description`. With no docs summary, they show nothing under the name.
- **Reference sets** (API, SDK, CLI, MCP tools) use the full width in three panes:
  - left menu 260–300 px, independently scrolling, no horizontal scroll;
  - centre article;
  - right code panel 360–480 px, sticky.
  - Below about 1024 px the code panel stacks under each operation. Below about 768 px the menu becomes a drawer.
- **Guides and Knowledge base** use two panes: menu and article. The article's "On this page" list sits at the right on wide screens.
- Every existing URL, page key and anchor keeps working (PD-D35).

## Why

Stripe opens documentation as its own place: one header, the sidebar, the page. The Project frame belongs to work tracking, and repeating it costs about 450 px of height before the first line of documentation (owner's screenshot at 1920×1008).

## Rejected

- Keeping tabs and shrinking them. The owner asked for them gone.
- A separate documentation app or domain. That is a bigger change than the problem, and access control already lives in the Project.

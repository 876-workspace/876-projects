---
id: D16
status: proposed
date: 2026-11-16
amends: PD-D33
---

# D16: Finish PD Phase 17 for PROJ as data-only adoption, after the owner approves its manifest

## Context

PD Phase 17 (brief `plans/progressive-documentation-standard/briefs/17-proj-first-map-and-clean-up.md`) was meant to:

- seed PROJ's five products (Projects web app, Projects API, MCP server, eight76 CLI, Projects SDK);
- place every page;
- archive retired and internal pages;
- generate the API reference and error catalog.

It has no report and the catalog shows one product. Without it, reader and navigation fixes still show old route pages in the API reference.

## Decision

- Phase 9 of this plan runs brief 17's steps with these changes:
  1. **No prose edits.** D02 holds.
  2. Internal route pages are **re-placed** to For maintainers (D07) instead of archived, unless retired.
  3. The MCP tools and TypeDoc SDK collectors run as well as OpenAPI and the error catalog.
  4. The before-and-after manifest (every page: old placement, new placement, archived or kept) is shown to the owner **before** any archive or move, and nothing moves until he approves.
- PD-D35 applies: archive, never delete. Moved pages keep their ids, keys, revisions and links.

## Why

It is structure, not rewriting, and it is the step that makes the reference read like Stripe's. The owner's explicit approval keeps D02's promise visible.

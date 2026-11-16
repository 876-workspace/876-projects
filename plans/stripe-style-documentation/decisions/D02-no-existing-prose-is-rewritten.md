---
id: D02
status: proposed
date: 2026-11-16
---

# D02: No existing page prose is rewritten; structure, placement and presentation change

## Context

Owner, 2026-11-16: "we're not going to rewrite any documentation for 876 projects … we are simply reviewing existing documentation that exists to ensure that this never happens again." He also said the docs content "must be detailed".

## Decision

- No stored section, field value, title or summary of an existing page is edited by this plan, by hand or by an agent.
- What may change for existing pages:
  1. **Presentation.** How the reader shows them (D03, D04, D05).
  2. **Computed labels and placement.** Menu labels and groups computed by the API (D06, D07).
  3. **Placement data**, through PD Phase 17's data steps: Software map entities, parents, `lifecycle: archived`. This is under PD-D35 (identity, history and links kept) and needs the owner's approval of the before-and-after manifest (D16).
  4. **Generated pages**, created by the existing collectors (OpenAPI, error catalog, TypeDoc, MCP tool registry). These are new generated pages, not rewrites.
- The new standard (D06, D09, D10, D11) applies to writes made after it ships. Old pages that break it are listed in Maintain as findings. They are not fixed in this plan.

## Why

The owner wants the standard settled before more pages are written, and the existing PROJ pages are a known mixed-quality corpus (PD plan §2). Rewriting them now costs tokens on pages the owner is not reading, and would hide whether the new instructions work.

## Consequences

- Some old PROJ pages will still read badly in the body. The plan accepts that. Navigation, chrome and maintainer data improve for every page, because those are computed.
- Verification (Phase 10) uses fixtures that copy the screenshot pages. It never edits live data.

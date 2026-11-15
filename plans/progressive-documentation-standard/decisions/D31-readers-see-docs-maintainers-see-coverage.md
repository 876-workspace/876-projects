---
id: D31
status: accepted
date: 2026-11-14
---

# D31: Readers see documentation; maintainers see coverage

## Context

The first thing on PROJ's Docs page is a table titled by its description "Readiness across documentation units and reconciliation obligations with Plan, Issue, Run, and report provenance", with tabs "All units & obligations", "Current", "Needs update", "Missing", "Under review" (`src/features/projects/docs/project-docs-readiness.tsx`, placed by `src/app/(app)/projects/[projectId]/docs/page.tsx`). Each row shows a raw page key (`unit-c40674f375c9150cfdbedb2bf672e420`) and a "Traces to" chip that links the page's own entity back to itself. The owner: "we can maybe still have that and we can maybe even find a proper structure to that", and later chose to have it moved out of the reader.

Maintain mode exists (`DocsModeToggle`, `/docs/maintain`) for people with `docs.maintain`.

## Decision

- The reader (Docs hub, Project Docs tab, product, doc set and page) shows no status table and no counts.
- Maintain mode gets a **Coverage** tab that holds the table, with:
  - tabs `All`, `Up to date`, `Out of date`, `Not written`, and `Awaiting approval` only when the effective `docs.approval` is `on` (D29);
  - columns `Page` (title, linked), `Product`, `Doc set`, `State`, `Changed by`, `Updated`;
  - `Changed by` lists only the Plan, Issue, Run and Report that produced the page; the page's own entity is never shown as a trace;
  - no raw page key, unit key or entity id anywhere in the row;
  - pages that belong to the Project itself (D27) show the Project's name as their product.
- The `Product` and `Doc set` columns appear once the catalog read exists (Phase 16a). Until then the column `Kind` shows the page kind's plain label.
- Phase 8c later replaces the data behind the tab with the gap computation (D11) and adds "Document this area". The tab, its place and its labels stay.

## Why

A status table is a maintainer's to-do list. Readers want the documentation; the people who keep it current want the list, in plain words and without internal identifiers.

## Rejected

- Keeping a small summary ("26 of 31 up to date") on the reader home: it is the first thing a reader would read and it says nothing about the product.

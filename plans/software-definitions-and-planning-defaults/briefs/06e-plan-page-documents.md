---
size: small
parent: 06-plan-documents
dependsOn:
  - 06d-cli-collect-and-export
scopePaths:
  - src/features/plans
  - src/app/(app)
  - src/lib/client
forbiddenPaths:
  - apps/api
  - sdk
---

# Phase 6e: Documents on the Plan page

Size: S. Worker: Gemini Flash High. Parent: `06-plan-documents.md`. Depends on: 06d accepted.

## Goal

The Plan page lists the Plan's documents grouped by kind, and a person can open one to read it. Proven by the web tests below.

## Confirm first (orchestrator, before launch)

- Where the Plan page lives (`find src/app -path "*plans*" -name "page.tsx"`) and which component renders its body and side sections. Name the files here and trim `scopePaths` to them.
- How the web client reaches plan reads (`src/lib/client`), and the SDK methods `plans.documents.list` and `plans.documents.get` from 06c.
- How the Plan page renders Markdown elsewhere (the component used for the Plan body); documents use the same component.

## Context

- Kind labels, exactly: `plans/software-definitions-and-planning-defaults/guidance/planning-records.md` §7: `Runbook`, `Guidance`, `Research`, `Verification`, `Reference`, `Other file`.
- `.agents/rules/frontend/index.md`: the rows for components, data loading and UI copy. If you add a route, read the matching guide in `node_modules/next/dist/docs/` first.

## Decisions that apply

- **D12**: "The Plan page lists documents grouped by kind."

## Steps

1. Add a section `Documents` to the Plan page, shown only when the Plan has at least one document. Group by kind in the order runbook, guidance, research, verification, reference, other, each group under its label. Each row shows the title and the path.
2. Selecting a row opens the document: its title, its path, and its body rendered with the Plan body's Markdown component for `.md` files and as preformatted text for the other extensions.
3. The list loads summaries only. A body is loaded when a document is opened.
4. Add the section heading `Documents` and the empty-body text `This file is empty.` as the only new copy.

## Tests

- A Plan with a runbook and two research documents renders two groups with the right labels and three rows.
- A Plan with no documents renders no `Documents` section.
- Opening a row calls the get client once and renders the body.

## Verification

```bash
pnpm exec vitest run src/features/plans
pnpm exec eslint src/features/plans
```

Adjust the paths to the files named under "Confirm first".

## Report

`plans/software-definitions-and-planning-defaults/reports/06e-plan-page-documents-report.md`.

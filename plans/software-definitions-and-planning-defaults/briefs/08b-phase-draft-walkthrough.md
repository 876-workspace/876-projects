---
size: small
parent: 08-why-it-is-this-way
dependsOn:
  - 08a-decisions-cite-plan-documents
  - 05-planning-folder-default-and-guide
scopePaths:
  - apps/api/src/modules/plans
  - apps/api/src/modules/delivery
  - mcp/src/planning-tools.ts
  - mcp/src/planning-tools.test.ts
forbiddenPaths:
  - apps/api/prisma
  - sdk/src/guidance
---

# Phase 8b: The phase draft carries "How it works now"

Size: S. Worker: Gemini Flash High. Parent: `08-why-it-is-this-way.md`. Depends on: 08a accepted; Phase 5 (the report section `walkthrough`).

## Goal

`phase_docs_draft` returns, for each completed report of the phase, the worker's explanation of how the result works, so whoever writes the pages that span workers starts from it. Proven by the API and MCP tests below.

## Confirm first (orchestrator, before launch)

- The service function that builds the phase docs draft (the MCP tool `phase_docs_draft` in `mcp/src/planning-tools.ts`, line 754, calls it). Name its file, its function and the order of the parts of its Markdown. Trim `scopePaths` to that file and its test.
- How it obtains report summaries today, and whether it has each report's body.

## Context

- The tool's description says the draft is "computed on demand from stored records: objective, linked Issues, accepted Decisions, completed Execution report summaries, known changed paths and suggested pages to update. Nothing is stored."
- `extractSections` (`sdk/src/guidance/contracts.ts`, line 1001) splits a report body into sections by heading and synonyms. The section `walkthrough` has the heading "How it works now" and the synonyms "Walkthrough", "How it works", "Explanation".

## Decisions that apply

- **D14**: "`phase_docs_draft` includes the walkthrough of each completed report in the phase, under the heading 'How it works now', ahead of the changed paths."
- **D13**: nothing is written automatically; the draft is input for a person or an agent.

## Steps

1. In the draft builder, for each completed implementation report of the phase, extract the `walkthrough` section with `extractSections`.
2. Add a part to the draft, directly before the changed paths, with the heading `## How it works now` and, for each report that has the section, a sub-heading with the Brief's title (or the Execution's title when it has no Brief) followed by the section's text, at most 4000 characters each; a longer text is cut at a line end and followed by the line `(cut; read the full report)`.
3. Reports without the section are skipped. When no report has it, the part is omitted.
4. The whole draft keeps its existing size bound. When adding walkthroughs would exceed it, include them in report order until the bound is reached and end the part with `(more reports; read them with execution_reports_list)`.
5. The MCP tool's description gains no text; the tool returns the draft as it does today.

## Tests

- A phase with two completed reports that each have "How it works now" yields a draft whose `## How it works now` part has both texts under their Brief titles, and that part comes before the changed paths.
- A report that uses the synonym heading "Walkthrough" is included.
- A phase whose reports have no such section yields a draft without the part.
- A walkthrough of 6000 characters is cut and marked.

## Verification

```bash
pnpm --filter @876/projects-api exec vitest run src/modules/plans src/modules/delivery
pnpm --filter @876/projects-mcp exec vitest run src/planning-tools.test.ts
```

Narrow the first command to the test file of the builder named under "Confirm first".

## Report

`plans/software-definitions-and-planning-defaults/reports/08b-phase-draft-walkthrough-report.md`.

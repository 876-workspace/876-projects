---
size: small
parent: 06-plan-documents
dependsOn:
  - 06c-api-sdk-and-tools
scopePaths:
  - cli/src/plans.ts
  - cli/src/plans.test.ts
  - apps/api/src/modules/plans/plan-export.render.ts
  - apps/api/src/modules/plans/plan-export.assets.ts
forbiddenPaths:
  - apps/api/prisma
---

# Phase 6d: CLI collection and export

Size: S. Worker: Gemini Flash High. Parent: `06-plan-documents.md`. Depends on: 06c accepted.

## Goal

`eight76 plans import` sends every text file of the folder, not only Markdown, and `eight76 plans export` writes a Plan's documents back to their paths. Proven by the CLI tests below.

## Added from the 06b review

The CLI's plan import must pass the import result's `documents` and `skippedTools` as the fourth argument of `formatPlanImportSummary` (`sdk/src/planning-folder.ts`) so its summary shows document counts and `Not uploaded:` lines. Add a test.

## Confirm first (orchestrator, before launch)

- In `cli/src/plans.ts`: the function that walks the folder (near line 30; its comment says "Markdown files and the folder's own manifest; other JSON (package.json) is not plan content"), the import command, and the export command with the place it writes files and `manifest.json` (near lines 300–390). Name the functions here.
- Whether export is rendered by the API (`apps/api/src/modules/plans/plan-export.render.ts`) or assembled in the CLI from reads. If the API renders it, documents are added there; if the CLI assembles it, it calls `plans.documents.list` and `get` (06c). Decide here and trim the scope to the one that applies.

## Context

- Document limits and extensions: `.md`, `.txt`, `.json`, `.yaml`, `.yml`, `.csv`; 512 KB; `tools/` is never sent.
- `manifest.json` is written by the importer and maps each file to the record it became (D10).

## Decisions that apply

- **D12**: "`eight76 plans export` writes documents back to their paths… `tools/` stays ignored."
- **D10**: "`manifest.json` is written by the importer and never by hand."

## Steps

1. **Collect.** The folder walk includes files with the six extensions anywhere under the folder except `tools/`, and still reads `manifest.json` only at the folder root as the manifest. A JSON file elsewhere (for example `research/data.json`) is plan content. Files larger than 512 KB are not read into memory; they are listed after the import summary as `Not sent: {path}. Larger than 512 KB.`
2. **Summary.** Print the document lines the import result now carries (06b), after the existing lines.
3. **Manifest.** Each stored document gets an entry in `manifest.json` in the same form as the other files, with its kind and document id.
4. **Export.** Write each document of the Plan to its path under the export folder, creating folders as needed, byte for byte as stored. An existing file with different content is overwritten only with the same confirmation the export already asks for other files.

## Tests

- A folder with `runbook.md`, `research/notes.txt`, `research/data.json`, `references/diagram.png` and `tools/watch.sh` sends the first three; the PNG and the script are not sent.
- Export of a Plan with two documents writes both files with identical bytes.
- A round trip (import, export to an empty folder, compare) reproduces every document file.

## Verification

```bash
pnpm --filter @876/agent-runtime exec vitest run src/plans.test.ts
cd /root/projects/876-projects/cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

If the CLI type-check is killed, record "could not run here".

## Report

`plans/software-definitions-and-planning-defaults/reports/06d-cli-collect-and-export-report.md`.

---
size: small
dependsOn:
  - 07c-documentation-briefs-and-first-map
scopePaths:
  - sdk/src/guidance/seed.ts
  - sdk/src/guidance/agent-instructions.ts
  - sdk/src/guidance/contracts.ts
  - sdk/src/guidance/contracts.test.ts
  - mcp/src/agent-instructions.ts
  - mcp/src/guidance-instructions.ts
  - mcp/src/vocabulary-instructions.test.ts
forbiddenPaths:
  - apps/api
---

# Phase 12: Process guide and record sections

Size: S. Worker: Gemini Flash High. Depends on: 07c accepted (both edit `sdk/src/guidance/seed.ts` and `contracts.ts`); definitions plan Phases 5 and 7 merged. Not split.

## Goal

Agents are offered one common shape for a delivery, are told documentation as "read, write, check", and the Plan, Brief and Report templates have a place for documentation that warns nobody when it is absent. Proven by the SDK and MCP tests below.

## Confirm first (orchestrator, before launch)

- The array `cards` in `sdk/src/guidance/seed.ts`: the shape of one entry (the existing `projects/cards/finish` has `slug`, `name`, `summary`, `rules`).
- Where the core contract body is defined (the artifact `projects-core`; its last paragraph starts "Docs are part of the work") and where the MCP server instructions carry the same paragraph (`mcp/src/agent-instructions.ts` or `mcp/src/guidance-instructions.ts`). Name both locations here.
- The report template `report-implementation` has the section `walkthrough` (definitions plan Phase 5).
- How a section's `use` becomes `disabled` for one organization. If no mechanism exists, step 6 is dropped from this brief and filed as an Issue; say which here.

## Context

- `sdk/src/guidance/seed.ts`: arrays `guides` (entries `{ slug, name, summary, changeSummary, body }`) and `cards`.
- `sdk/src/guidance/agent-instructions.ts`: `WORKER_INSTRUCTIONS` and `ORCHESTRATOR_INSTRUCTIONS`, template literals with one paragraph per line.
- `sdk/src/guidance/contracts.ts`: `DOCUMENT_TEMPLATES`; `ContractSectionUse` is `'required' | 'conditional' | 'recommended' | 'optional' | 'disabled'`.
- `plans/progressive-documentation-standard/guidance/agent-text.md` §2.1, §2.3, §8, §9, §10, §11 and §12.

## Decisions that apply

- **D17**: "876 is a surface for records… The eight stages are a pattern, offered when nothing else is given… It uses no 'must'."
- **D18**: "'Read, write, check' replaces the end-of-work paragraph in the core contract and in the MCP server instructions."
- **D19**: three sections with the use `recommended`; "`recommended` sections are never reported as missing by the completeness check."
- **D26**: the standard is delivered by the server; nothing is copied into repository instruction files.

## Steps

1. **Guide.** Append to `guides`, after `projects/planning-folder`, the entry `projects/process` with the slug, name, summary, changeSummary and body of `guidance/agent-text.md` §8.
2. **Card.** Append to `cards` the entry `projects/cards/docs-loop` with the name, summary and six rules of §9.
3. **Core contract.** Replace the paragraph that starts "Docs are part of the work" with the text of §10, in both locations named under "Confirm first".
4. **Defaults.** In `ORCHESTRATOR_INSTRUCTIONS`, insert the paragraph of §12 as a new line directly before the line that starts `Write the Plan so that someone with none of your context`. In `WORKER_INSTRUCTIONS`, replace the line that starts `Docs are in scope:` with the worker paragraph of §12.
5. **Progressive docs guide.** In the entry `projects/progressive-docs`: insert the text of §2.1 directly after the section `## The loop`; replace the whole section `## Writing a page` with the text of §2.3; set `changeSummary` to the value at the top of §2.
6. **Template sections.** Add the three sections of §11 with `use: 'recommended'`: `documentation` to the template `plan` directly after `phases`; `docs` to `brief` and to `brief-small` directly before `verification`; `docs` to `report-implementation` directly after `walkthrough`. Wire `disabled` for an organization whose Documentation module is off through the mechanism named under "Confirm first".

## Tests

- Seed: `projects/process` and `projects/cards/docs-loop` exist. The body of `projects/process` contains `Every record here is optional.` and does not match `/\bmust\b|\brequired\b/i`.
- `mcp/src/vocabulary-instructions.test.ts`: `ORCHESTRATOR_INSTRUCTIONS` contains `guidance_get("projects/process")`; `WORKER_INSTRUCTIONS` contains `"What is known"`; the composed server instructions contain `Read: before you plan or change code`.
- `sdk/src/guidance/contracts.test.ts`: the three sections exist with `use: 'recommended'` in the stated positions; `evaluateDocument('plan', <a complete plan without a Documentation section>)` returns no finding; `evaluateReport` on a complete implementation report without a Documentation section returns no finding.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/guidance
pnpm --filter @876/projects-mcp exec vitest run src/vocabulary-instructions.test.ts src/guidance-tools.test.ts
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

Then, for each of the seven guidance texts you installed, `grep -c` its first eight words in the file you installed it in; each prints `1` (the core contract paragraph prints `1` in each of its two locations).

## Report

`plans/progressive-documentation-standard/reports/12-process-guide-and-record-sections-report.md`.

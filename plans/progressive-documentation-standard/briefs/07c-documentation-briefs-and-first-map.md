---
size: small
parent: 07-gaps-and-documentation-runs
dependsOn:
  - 07b-docs-gaps-tool
scopePaths:
  - sdk/src/brief-kind.ts
  - sdk/src/guidance/contracts.ts
  - sdk/src/guidance/contracts.test.ts
  - sdk/src/guidance/seed.ts
  - mcp/src
  - apps/api/prisma/migrations/20261114210000_brief_kind_documentation
  - apps/api/src/modules/delivery
forbiddenPaths:
  - apps/api/prisma/schema
---

# Phase 7c: Documentation Briefs and the first map

Size: S. Worker: codex sol high. The Brief kind is stored with a CHECK constraint, so this brief includes one migration (orchestrator confirmed 2026-11-14): create `apps/api/prisma/migrations/20261114210000_brief_kind_documentation/migration.sql` that drops `projects_briefs_kind_check` and adds it again with `'documentation'` added to the list in `20261027130000_brief_kind`. Do not edit that migration and do not apply any migration. Update every API enum or schema that lists the Brief kinds (search `'verification'` under `apps/api/src/modules/delivery`). Parent: `07-gaps-and-documentation-runs.md`. Depends on: 07b accepted.

## Goal

A Brief can be of the kind `documentation` with its own Brief and report templates, and the agent guide describes the first map and documentation Runs. Proven by the SDK tests below.

## Confirm first (orchestrator, before launch)

- Every place that enumerates Brief kinds: `grep -rn "'verification'" --include=*.ts sdk/src apps/api/src mcp/src cli/src src | grep -v test`. List here the ones that need `documentation`. Known: `briefKindSchema` in `sdk/src/brief-kind.ts`, `REPORT_TEMPLATE_BY_BRIEF_KIND` and `reportSectionsForKind` in `sdk/src/guidance/contracts.ts` (lines 859, 959).
- Whether the Brief kind is stored in a database column with a constraint. If it is, this brief needs a migration and goes to the Sonnet worker.
- The guide `projects/progressive-docs` still has a section `## Starting a project`.

## Context

- `sdk/src/brief-kind.ts`: `briefKindSchema` is `z.enum(['research','design','plan','implementation','review','verification','other'])`.
- `sdk/src/guidance/contracts.ts`: `DOCUMENT_TEMPLATES` (line 24) holds every template as `{ key, name, summary, sections: [{ key, heading, synonyms, use, when?, purpose }] }`; `REPORT_TEMPLATE_BY_BRIEF_KIND` maps a Brief kind to a report template key.
- `plans/progressive-documentation-standard/guidance/agent-text.md` §2.4 and §5.

## Decisions that apply

- **D11**: "New brief kind `documentation` with the Brief template and report template… A documentation Run is split by entity: one Brief per Product Area or Subsystem."
- **D10**: the first map is five fixed steps; "No new tool."
- **D17**: the guide describes; it does not require.

## Steps

1. Add `'documentation'` to `briefKindSchema`, directly before `'other'`, and to every enumeration listed under "Confirm first".
2. Add the template `brief-documentation` to `DOCUMENT_TEMPLATES` after `brief-small`: name and summary from `guidance/agent-text.md` §5; one section per line of the first fenced list there, in order. Each line is `key: heading | purpose`. `use` is `required`, except `known`, which is `conditional` with `when: 'any exist'`. `synonyms` is an empty array.
3. Add the template `report-documentation` after `report-research`: name `Documentation report`, summary `What one documentation Brief published, what it could not confirm and what a person has to decide.`, one `required` section per line of the second fenced list in §5.
4. Map `documentation` to `report-documentation` in `REPORT_TEMPLATE_BY_BRIEF_KIND`.
5. In `sdk/src/guidance/seed.ts`, entry `projects/progressive-docs`: replace the whole section `## Starting a project` with the text of `guidance/agent-text.md` §2.4 (it contains two sections: `## Starting on a repository: the first map` and `## Documentation Runs`). Escape each backtick. Change no other section.
6. Where the MCP describes the Brief `kind` parameter, add `documentation` to the list of values in the same style as the others.

## Tests

In `sdk/src/guidance/contracts.test.ts`:

```ts
it('has a brief and a report template for documentation work', () => {
  expect(briefKindSchema.options).toContain('documentation')
  expect(findTemplate('brief-documentation')!.sections.map((s) => s.key)).toEqual([
    'goal', 'entity', 'scope', 'pages', 'known', 'verification', 'report',
  ])
  expect(REPORT_TEMPLATE_BY_BRIEF_KIND.documentation).toBe('report-documentation')
  expect(reportSectionsForKind('documentation').map((s) => s.key)).toEqual([
    'outcome', 'pages', 'unconfirmed', 'questions', 'not-done',
  ])
})
```

A documentation report that lacks "Questions for a person" is reported by `evaluateReport`. The seed test asserts the guide body contains `## Starting on a repository: the first map` and `## Documentation Runs` and no longer contains `## Starting a project`.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/guidance src/brief-kind.test.ts
pnpm --filter @876/projects-mcp exec vitest run src/vocabulary-instructions.test.ts
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

If `src/brief-kind.test.ts` does not exist, drop it from the command and say so.

## Report

`plans/progressive-documentation-standard/reports/07c-documentation-briefs-and-first-map-report.md`.

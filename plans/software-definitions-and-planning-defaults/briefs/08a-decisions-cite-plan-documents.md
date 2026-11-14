---
size: small
parent: 08-why-it-is-this-way
dependsOn:
  - 06c-api-sdk-and-tools
scopePaths:
  - sdk/src/types.ts
  - sdk/src/decision-mentions.ts
  - apps/api/src/modules/delivery/delivery.decision-references.ts
  - apps/api/src/modules/delivery/delivery.decision-references.test.ts
  - mcp/src
forbiddenPaths:
  - apps/api/prisma
---

# Phase 8a: Decisions cite Plan documents

Size: S. Worker: **Sonnet, effort medium** (reference validation and access). Parent: `08-why-it-is-this-way.md`. Depends on: 06c accepted.

## Goal

A Decision can reference a Plan document with the relation `supports`, the reference is validated like every other target, and listing a Decision's references never reveals a document's body. Proven by the API tests below.

## Confirm first (orchestrator, before launch)

- Read `apps/api/src/modules/delivery/delivery.decision-references.ts` in full. State here how a target is checked to exist per target type (the function near lines 77–128), how references are listed with a label for their target, and how the reverse lookup works.
- Whether `targetType` has a database constraint. `DecisionReference.targetType` is a plain string column in the schema; confirm no CHECK exists in the migrations.
- Whether target types are listed anywhere else that must stay in step (`sdk/src/decision-mentions.ts`, MCP parameter descriptions, the web decision components).

## Context

- `decisionTargetTypeSchema` (`sdk/src/types.ts` near line 4842): `plan`, `phase`, `brief`, `issue`, `goal`, `doc`, `software-entity`, `code-path`, `pull-request`, `decision`, `execution`, `report`.
- `decisionRelationSchema`: `governs`, `implements`, `documents`, `supports`, `conflicts-with`.
- `PlanDocument` (06a): `id`, `planId`, `kind`, `path`, `title`.

## Contracts

- `decisionTargetTypeSchema` gains `'plan-document'`, placed after `'plan'`.
- `targetId` for that type is the `PlanDocument` id.
- Only the relation `supports` is accepted for it; any other relation is rejected with the existing invalid-reference error.
- A listed reference to a Plan document carries the label `{title} ({path})` and the Plan id. It carries no body.

## Steps

1. Add the target type to the schema.
2. Validation: the document must exist in the same tenant; the relation must be `supports`. Reuse the existing error for a missing target.
3. Listing and reverse lookup: resolve the label and Plan id for `plan-document` targets in the same way other targets are resolved. When the caller cannot read the Plan the document belongs to, the label is `A document of a plan you cannot open` and the Plan id is absent.
4. Deleting a Plan deletes its documents (06a); a reference to a deleted document is then reported by the existing consistency check for missing targets. Add a test, not code.
5. Add `plan-document` wherever the lists named under "Confirm first" enumerate target types, in the same style.

## Tests

- Creating a `supports` reference to a Plan document succeeds and lists with its label.
- A `governs` reference to a Plan document is rejected.
- A reference to a document id in another tenant is rejected as missing.
- A caller who cannot read the Plan lists the reference with the redacted label and no Plan id; the response JSON contains neither the title nor the path.
- After the Plan is deleted, the consistency check reports the reference's target as missing.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/types src/decision-mentions.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.decision-references.test.ts
pnpm test:api:delivery-db
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

## Report

`plans/software-definitions-and-planning-defaults/reports/08a-decisions-cite-plan-documents-report.md`.

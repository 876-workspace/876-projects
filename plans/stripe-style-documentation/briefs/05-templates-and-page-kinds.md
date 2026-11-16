# Phase 5: Templates and page kinds

Decisions: D05 (tiers and labels), D06 (`sidebarLabel`), D07 (`audience`), D10, D15. Text from `guidance/agent-text.md` §3–5 is installed verbatim. Read `research/code-map.md` §15–17.

## Goal

Every template field has a `tier` and, where readers see it, a `label`. The `business-rule`, `workflow`, `how-to`, `integration`, `endpoint`, `data-model` and `permissions` kinds follow D10's shapes. The new `message` kind exists. `regions` and `dataHandling` exist. `compactDocsTemplate()` gives writers the shape, one good and one bad example, and the checklist.

## Confirm first

- `defineDocsTemplate`, `FIELD_SECTIONS` and the field level shape (code map §15). Add `tier` and `label` next to `level`. Do not invent a second structure.
- `compactDocsTemplate()` (`sdk/src/docs-templates.ts:1503`) is tested in `sdk/src/docs-templates.test.ts` (~line 169) with a budget of 2400 characters (700 for undescribed kinds). **Phase 0 decision:** that budget applies to the field-list part only. The verbatim shape, example and checklist are appended outside it. Change the test to measure the field-list part, and add a test that the guidance parts are present verbatim.
- `DOCS_ARCHETYPES` (`sdk/src/docs-archetypes.ts`) **still drives** `categoryGroups` (`docs-category-settings.tsx`, `apps/api/src/modules/docs/docs.project-config*.ts`, `docs.reads.ts:365`), which order hand-written pages (PD-D27). **Do not retire it.** Remove only the retired `'Live'` group (line ~58) from `DEFAULT_ARCHETYPE_GROUPS['projects-app']`, and update its tests.
- Whether page metadata can hold `sidebarLabel`, `regions` and `audience` without a migration (code map §17). If not, write one migration (not applied) adding nullable columns, named per the repository's migration naming.

## Owns

`sdk/src/docs-templates.ts`, `sdk/src/types/docs-units.ts`, `sdk/src/types/docs.ts` (kinds), `sdk/src/docs-archetypes.ts` and its importers' references, the migration if needed, and their tests. `DOCS_SETS` lives in `docs-templates.ts`: add `message` to Knowledge base.

## Steps

1. Add `tier: 'reader' | 'detail' | 'maintainer'` (default `reader`) and `label?: string` to template fields. Assign tiers to every field of every kind:
   - `detail`: `sources`, entry-point `source`, `enforcedAt`, `thrownBy`, `formula` (when code), `inputs[].source`, permission keys, `dataFlow`, architecture containers' code paths;
   - `maintainer`: `openQuestions`, `notEnforced`, `status` (rule status), `confidence`;
   - everything else: `reader`.
   - List every assignment in the report as a table.
2. Give each `reader` field a `label` in plain words. Examples: `enforcedAt` "Where it's checked"; `sideEffects` "What else happens"; `failureBehaviour` "When it fails"; `dataScope` "Which records it reaches"; `entryPoints` "Where to find it".
3. Rewrite the sections of `business-rule`, `workflow`, `how-to`, `integration`, `endpoint`, `data-model` and `permissions` to D10's table. Add these fields (with levels and tiers):
   - `business-rule`: `workedExample`, `cases`, `userExperience`, `edgeCases{case,behaviour,recovery}`;
   - `integration`: `limits`, `failures{situation,certain,systemAction,userSees,fix}`, `dataHandling`, `disconnect`;
   - `how-to`: `failures`, `testIt`;
   - `workflow`: `notAllowed`, `badges`;
   - `endpoint`: `audience`, `sideEffects`, `sidebarLabel`;
   - `permissions`: `grid{action, roles{}}`, `invariants`.
   - Keep existing field keys. Existing pages must still render.
4. Add the `message` kind with D10's sections and fields: `channel`, `trigger`, `recipients`, `contents`, `variables`, `attachments`, `toggle`, `deliveryStatuses`, `failures`, `duplicates`, `example`. Add `regions` and `dataHandling` where D15 says. Add a docs rule only in Phase 7 (not here).
5. Put `message` in `DOCS_SETS` Knowledge base, group by Product Area. The reader's group title for messages is "Emails and messages".
6. `compactDocsTemplate(kind, depth)` returns, before the field list:
   - the shape from `guidance/agent-text.md` §3 for that kind;
   - then the kind's example from §4 (business-rule, endpoint and how-to have one; for other kinds include none);
   - then the checklist from §5.
   - Verbatim. Respect depth filtering for fields.
7. Add `sidebarLabel` (≤ 35 characters) and `regions` (ISO codes or `all`) to the unit input schema as optional fields, and `audience` for `endpoint` pages. Length validation is a schema error. Title rules are Phase 6's checks.
8. `DOCS_ARCHETYPES`: remove the 'Live' group only (Confirm first).

## Tests

- Template tests:
  - every field has a tier;
  - `message` validates;
  - an old `business-rule` page with only old fields still validates and renders sections;
  - `compactDocsTemplate` output contains the shape and checklist text for business-rule.
- Schema tests for `sidebarLabel` length.
- Run the SDK tests from the code map §22 and the SDK typecheck.

## Done when

Plan §6, Phase 5 row.

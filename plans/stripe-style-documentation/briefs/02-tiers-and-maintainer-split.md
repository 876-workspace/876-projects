# Phase 2: Tiers and the maintainer split

Decisions: D04, D05. Read `research/code-map.md` §5–7. Depends on Phase 5's `tier` and `label` on template fields. If Phase 5 is not merged, stop.

## Goal

The reader renders fields by tier:

- readers get only `reader` fields, plus the collapsed `detail` block;
- `maintainer` fields reach only people with `docs.maintain`, and the server strips them;
- readers see no trust, status, evidence, approval or open-question text;
- maintainers see a status dot;
- `summary` is the subtitle under the title.

## Confirm first

- Every reader surface that renders verification, staleness, evidence or open questions (code map §5). Report C §4.3 lists them with line numbers. Use both.
- Where the page detail read is built in the API (`docs.reads*.ts`) and whether MCP reads use the same function with a different scope (risk in plan §9).
- Where `summary` is suppressed (code map §6) and where `unit:` and entity keys render raw (code map §7).

## Owns

`src/features/docs/components/docs-trust-line.tsx`, `docs-data.tsx`, `docs-fields.tsx`, `docs-feature-links.tsx`, `docs-about-page.tsx`, `docs-sources.tsx`, `src/features/docs/docs-units.ts`, and the page detail read in `apps/api/src/modules/docs/docs.reads*.ts`, with their tests.

## Steps

1. **API.**
   - The page detail read groups fields by the template tier.
   - For viewers without `docs.maintain`, it drops `maintainer` fields and every readiness, approval, confidence, rule-status, `possiblyStale` and open-question value.
   - MCP and agent reads keep every tier. Confirm the scope that distinguishes them, and do not change MCP behaviour.
2. **Reader article.**
   - Render the title, then `summary` as a one-sentence subtitle. Remove the suppression when `purpose` exists.
   - Render `reader` fields in their sections (PD-D32 rules unchanged).
   - Then a collapsed **How it's built** block with `detail` fields. Then **About this page**, collapsed: sources as readable repository links, the last check date in words ("Checked against the code on 3 November 2026"), revisions.
3. **Remove from the reader:**
   - `DocsTrustLine` under the title;
   - "Needs attention" and "Incomplete" banners;
   - "· Written from indirect evidence" on headings;
   - status chips in feature links;
   - "Observed in code" and "Undecided" badges;
   - openQuestions and notEnforced boxes.
   - Keep one exception: a neutral "Deprecated" notice when `lifecycle` is `deprecated`.
4. **Maintainer dot.** For viewers with `docs.maintain`, a small dot beside the title:
   - green: current;
   - amber: out of date, not yet checked, or incomplete;
   - grey: awaiting approval.
   - Its tooltip carries the existing trust-line text and links to the page in Maintain.
   - Reuse `docsReadiness` and the trust-line text function. Do not duplicate them.
5. **Labels.** Field labels come from the template field's `label`. `humanizeFieldName` is used only for custom fields with no label.
6. **Links.** Resolve `unit:` keys and entity keys to links (page title) or to the entity name. Never render a raw key.
7. **Permissions.** In the reader tier, show the template's plain `auth` and `permissions` sentence. Permission keys move to How it's built.

## Tests

- API tests: a reader receives no maintainer fields; a maintainer receives all; MCP read unchanged.
- Component tests: the fixture business-rule page renders no "Rule observed in code", "Where it is enforced" or file list outside How it's built; the dot shows only for maintainers; `summary` renders once.
- Run the API docs tests and the web docs tests from the code map §22.

## Done when

Plan §6, Phase 2 row.

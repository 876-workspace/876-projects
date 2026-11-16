# Phase 8 report: Guidance

Status: final. The 876 MCP report path was not used; this file is the report (per the launch instructions). Nothing is committed.

## Summary

The two documentation guides now carry the new standard, verbatim from `guidance/agent-text.md`:

- `projects/progressive-docs` contains §1 "Titles and menu labels", §2 "Writing for readers" and §7 "Where a page lives".
- `projects/process` contains §6 "Documentation".

The Plan template's Documentation section asks for the page table. The Brief and Small Brief templates' `docs` section is now "Pages you write", with the same columns.

## Files changed

- `sdk/src/guidance/seed.ts`: installs §1, §2 and §7 in `projects/progressive-docs`, and §6 in `projects/process`. Updates both guides' `changeSummary`.
- `sdk/src/guidance/contracts.ts`: changes the `plan` `documentation` purpose, and the `docs` heading, synonyms and purpose in `brief` and `brief-small`.
- `sdk/src/guidance/contracts.test.ts`: new tests for the template page table and §6 in `projects/process`.
- `sdk/src/guidance/seed-cards.test.ts`: new test for §1, §2 and §7 and their order in `projects/progressive-docs`.

`docs/architecture/editions-feature-map.md` also shows a diff in the working tree. That change came from another worker, not from me.

## Decisions applied

- **D06:** title and menu-label rules (§1).
- **D10:** reader-first writing (§2).
- **D12:** the Plan names and places pages, the Brief carries the rows, and the orchestrator owns critical areas (§6 and the templates).
- **D14:** where a page lives (§7).

## How it works now

`pnpm guidance:seed` (also part of `pnpm db:seed:deployment`) runs `syncSeed()`. Seeding writes a **drafted** revision of `projects/progressive-docs`, `projects/process`, `templates/plan`, `templates/brief` and `templates/brief-small`. Agents do not see a draft through `guidance_get` or `guidance_resolve` until the draft is released. Only `projects/cards/*` slugs are released automatically.

After release:

- An agent reading `projects/progressive-docs` learns how to title pages, how to write for non-coders and which Project a page belongs to.
- An agent reading `projects/process` learns to list the pages in the Plan's Documentation table before coding.
- Template rendering (`renderTemplateBody`) shows the six columns in the Plan's Documentation line and in the Brief's "Pages you write" line.
- Older Briefs headed "Docs you must publish" still match the section, because that heading is now a synonym.

## Placement choices (no text reworded)

- **§1, §2 and §7:** §1 and §2 are inserted directly after "What counts as a feature", as the brief asks. §7 follows them, before "What it does, the rules it follows, how it is built". The guide had no earlier D30 "Where a page lives" text, so nothing was replaced.
- **§6:** inserted as "## Documentation" directly before "## Documentation, when it is on: read, write, check". Planning comes before read, write and check.
- **Overlap left in place:** the older paragraph "If you write a Plan, say in it which pages each phase will create or update…" is still in the process guide. The brief did not authorize removing it. The orchestrator may want to drop it.
- **Template purposes:** `agent-text.md` gives no exact purpose strings for the templates. They are built only from §6 sentences, plus the existing clauses the sections already carried ("each undecided question it settles, by Decision" and "the Decisions that govern its code"):
  - plan: "Decide the pages before the code. List each page the work will add or change: | Page title | Kind | Menu label | Doc set | Group | New or update |. Also each undecided question it settles, by Decision."
  - brief and brief-small: "The rows of the Plan's Documentation table this worker owns: | Page title | Kind | Menu label | Doc set | Group | New or update |. The worker writes those pages after its code works, then runs docs_check. Also the Decisions that govern its code."

  Please review this wording.
- **`report-implementation`:** its `docs` section is unchanged, because the brief's steps do not ask for a change.

## Length budgets

- No length budget applies to guide bodies or template purposes. The only budgets are on cards: 600 characters in `cards.test.ts` and 120 words in `seed-cards.test.ts`.
- The `docs-loop` card was not touched.
- The process guide still has no "must" or "required", which its test enforces.
- Nothing overflowed.

## Checks

| Command | Result | Observed |
| ------- | ------ | -------- |
| `cd sdk && pnpm exec vitest run src/guidance --maxWorkers=2` | 6 files, 91 tests passed | observed (re-run after Prettier) |
| `cd sdk && pnpm exec vitest run src/resources/guidance.test.ts --maxWorkers=2` | 3 tests passed | observed |
| `cd mcp && pnpm exec vitest run src/vocabulary-instructions.test.ts src/guidance-tools.test.ts --maxWorkers=2` | 2 files, 15 tests passed | observed |
| `cd apps/api && pnpm exec vitest run src/modules/guidance/guidance.service.test.ts src/modules/guidance/guidance.sync.test.ts src/modules/plans/plans.completeness.test.ts src/modules/docs/__tests__/docs.known.test.ts --maxWorkers=2` | 4 files, 45 tests passed | observed |
| A one-off tsx script (outside the repo, deleted afterwards) compared each `text` fence of §1, §2, §6 and §7 with the seeded bodies using `includes` | all four true; the process guide has no "must" or "required" | observed |
| `pnpm exec prettier --check` on the 4 changed files | clean after `--write` on `contracts.ts` (only my lines changed) | observed |
| `guidance.integration`, `guidance.repository` and `guidance.permissions` tests (they need a database) | not run | could not run here (no database in this session) |
| SDK typecheck | not run | could not run here (it runs out of memory on this host) |

## Release step for the orchestrator (Phase 11, after the production seed; not run)

1. Run the production seed: `pnpm guidance:seed`, or `pnpm db:seed:deployment`.
2. Check its output for `drift`. When an artifact reports drift, the seed did not overwrite a console edit. Resolve the drift before releasing that slug.
3. Release these five slugs, in two steps per slug:
   - `projects/progressive-docs`
   - `projects/process`
   - `templates/plan`
   - `templates/brief`
   - `templates/brief-small`

   The two steps are needed because `promote-stable` requires `canaryRevisionId === revisionId`. The caller needs `guidance.publish` on the service scope and a verified operator.

```ts
for (const slug of ['projects/progressive-docs', 'projects/process', 'templates/plan', 'templates/brief', 'templates/brief-small']) {
  const { artifact, revisions } = await client.guidance.admin.retrieve(org, slug)
  const draft = revisions.filter((r) => r.source === 'seed').sort((a, b) => b.revision - a.revision)[0] // newest seeded revision
  await client.guidance.admin.release(org, slug, { action: 'publish-canary', revisionId: draft.id, expectedRevisionId: artifact.canaryRevisionId })
  await client.guidance.admin.release(org, slug, { action: 'promote-stable', revisionId: draft.id, expectedRevisionId: artifact.stableRevisionId })
}
```

The HTTP equivalent is `POST /v1/organizations/:organizationId/guidance-admin/:slug/releases` with body `{ "action": "publish-canary" | "promote-stable", "revisionId": "<drafted revision id>", "expectedRevisionId": <current canary or stable id or null> }`.

Checked against `guidance.repository.ts` `release()`:

- `expectedRevisionId` must equal the artifact's current pointer: the canary pointer for `publish-canary`, the stable pointer for `promote-stable`. Otherwise the call returns `conflict`.
- Revisions carry `revision` (a number) and `source` (`seed`, `console` or `api`). There is no state field; `drafted` is only the `syncSeed` result label.

No CLI or UI wraps this call (code map §20).

Then verify with `guidance_get('projects/progressive-docs')` and `guidance_get('projects/process')` (Phase 8 done-when).

## Needs (files I do not own)

- **Needs `sdk/src/docs-rules.ts`:** `briefHeading: 'Docs you must publish'` (line 439) → `'Pages you write'`. `brief_context` injects predicted requirements under that heading, so it now differs from the template heading. Matching still works through the synonym. `apps/api/src/modules/docs/__tests__/docs.known.test.ts:518` names the old heading in its test title only.

## Left

- The release itself (Phase 11).
- Decide whether to remove the older overlapping Plan paragraph in `projects/process`.

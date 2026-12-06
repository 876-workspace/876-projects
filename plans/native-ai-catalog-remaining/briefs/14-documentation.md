# Write the AI catalog documentation

Issue: PROJ-367 · Plan: Native AI catalog, Phase 14 · Worker: Gemini `gemini-4-neon` high on agy3, or `gemini-4-hydrogen` on agy or agy4

## Objective

Publish documentation pages for the AI catalog in 876 Projects, written from the merged code, in the Stripe docs style: short task-first pages, exact names, and examples that work. Docs live only in 876 Projects. Never add a docs folder or docs files to the repository.

## Where you work

Read-only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, all code phases committed). You publish pages through the 876 Projects `docs.write` workflow. Call `projects_describe` for `docs.write` before your first write, to get its input schema. You change no files in the repository except your report.

Before writing, read:

- `plans/native-ai-catalog/plan.md` and every Decision in `plans/native-ai-catalog/decisions/`;
- every report in `plans/native-ai-catalog/reports/` (they say what was actually built and where it deviated);
- the engineering handbook, `.agents/skills/engineering-handbook/SKILL.md`, and `.agents/rules/projects/titles.md` for titles.

Then call `projects_context` with these paths: `apps/api/src/modules/ai-catalog`, `cli/src/daemon/launch-target.ts` and `src/app/(app)/runs/ai-catalog`. Read the existing pages it lists, so you update them rather than duplicate them. In particular, update any page that still describes launch profiles.

## Pages

Write one page per topic, in project `PROJ`. Titles name the thing, in sentence case:

1. **AI catalogue**
   - What it holds: developers, families, models, providers, harnesses, plans.
   - Where the data comes from: models.dev, OpenRouter, Hugging Face lookups, and the harness seed.
   - How often it updates.
   - That unknown models never block work.
   - Link the pages below.
2. **Finding models**
   - Search by developer, family and model, with a trailing effort ("sonnet high").
   - Capability filters and the order of results.
   - The CLI (`eight76 catalog search`, `families`, `developers`), the MCP tools (`ai_catalog.search` and the others) and the catalogue pages.
   - Examples with real commands and output from the code. Run the CLI commands with `--help` to copy exact flags.
3. **Launching agents by model and effort**
   - `eight76 delegate --brief <id> --model <model> --effort <effort> [--account <account>] [--harness <harness>]`.
   - How the harness and account are chosen.
   - Installs in `~/.876/accounts.json` and their launch settings.
   - The one-time import of `profiles.json`.
   - Antigravity model names with efforts.
   - Routing policy `routesByRole` and `eight76 routing set --route`.
   - What still refuses a launch, and what only warns.
   - This page replaces every profile page. Mark the old pages for removal, or rewrite them in place if `docs.write` updates by slug.
4. **Cost and API-equivalent pricing**
   - Where prices come from, and their history.
   - Which price applies: the developer's API price for subscription and native runs, the gateway price for gateway runs.
   - The labels: API-equivalent, Reported, Mixed, Unknown.
   - "excludes N unpriced", context tiers, the cache hit rate and saving, and rollups that include delegated work.
   - State plainly that API-equivalent cost isn't a bill.
5. **AI delivery reports**
   - The breakdowns and the drill-down from developer to effort.
   - Requested versus effective effort.
   - Issue and Goal AI usage.
   - The platform metrics, and that they never name an organization.
6. **AI plans**
   - Shared and private plans, included families, and how to add a private plan.
7. **Catalogue administration**
   - The observation inbox, suggestions and backfill.
   - Sync status and history.
   - The platform operator's family and model edits, and how manual values survive syncs.
   - Running a sync: the internal route, `eight76 catalog sync`, `pnpm ai-catalog:sync`, and the hostbox timer for self-hosted installs.
   - Deprecation banners.
8. **What's next for the AI catalogue**
   - The "Later" items from `D13`, one line each, in plain words, without dates.

## Rules

- Write from the code and the reports, not from the Briefs. Where a report lists a deviation, document what was built.
- Every command, flag, route, field name and label must match the code. Check each with `grep` before publishing.
- No private infrastructure in pages: no hostnames, machine names, account names (such as `claude2` or `agy3`), personal paths or internal keys. Use placeholders such as `<account>`.
- No version numbers.
- Plain, short sentences. Sentence-case headings. Examples in fenced code blocks.

## Constraints

- Change no repository files except your report. Don't commit, push, switch branches, stash or reset.
- If your quota runs out, publish what is finished and list the unpublished pages in a partial report.

## Verification

- Each published page's slug or ID, returned by `docs.write`.
- `docs.check` (through `projects_workflow`), run after publishing, with its output.

## Deliverables

Write `plans/native-ai-catalog/reports/14-documentation.md`: Summary, a table of pages (title, slug or ID, new or updated), pages marked for removal, the `docs.check` output, Deviations.

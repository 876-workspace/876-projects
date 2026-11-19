# Phase 7 (writer): rewrite one group's repo docs as Markdoc pages, code first

Role: documenter. Model: Gemini Neon xhigh. One run per GROUP (named in your prompt). Owns ONLY: `plans/ecosystem-docs-engine/staging/<PROJECT_KEY>/**` for the project keys of your group, and your report. Read-only everywhere else, in both repos.

## Inputs
- `research/inventory.md` §2: every docs file with class (`rewrite`, `generated`, `history`, `obsolete`), owning application, project key and the code paths it describes.
- `research/docs-engine-spec.md` §1 (four layers), §3 (page formulas per page type), §4.2 (tags).
- The code itself. **Code first:** for every statement, check the code it describes. Where the old doc and the code disagree, the code wins; list each disagreement in your report.

## What to write
- Every `rewrite` file of your group becomes one or more Markdoc pages, in the right layer (Guides, Reference, Internals, Operations) and page formula. Plain words, short sentences, Stripe-style. No raw file paths in reader prose; put them in `{% source %}` / `{% under-the-hood %}`.
- `generated` files: do not rewrite; note which generator (Phase 6) covers each.
- `history` and `obsolete` files: do not migrate. List them; they are deleted with git history kept.
- One file per page: `staging/<KEY>/<layer>/<slug>.md` with front matter `title`, `summary`, `layer`, `kind` (the §3 page type), `sources` (code paths), `replaces` (old doc paths).

## Validate
Every page must pass the Phase 5a validator. Run it with a short node script that imports `validateMarkdoc` (or the exported validate function) from `sdk/src/docs-markdoc` via `pnpm --filter @876/projects exec tsx <script>`; keep the script under `staging/` and delete it at the end. Report the result per page; zero errors required.

## Do not
Write to 876 Projects (no MCP, no API). Delete or edit any repo doc or plan folder (the orchestrator does that after upload). Touch `plans/mcp-tool-surface/**`.

## Report
`reports/07-<group>-report.md`: per old file → new pages (or why not migrated), code/doc disagreements, validation results, pages needing a human decision.

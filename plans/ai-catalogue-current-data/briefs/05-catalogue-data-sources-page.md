# Write the AI catalogue data sources page

Issue: PROJ-700 · Plan: Current AI catalogue data, Phase 5 · Worker: Gemini Neon high

## Objective

One 876 Projects documentation page that explains where the AI catalogue's plans, models, harness bindings and logos come from, how often they are checked, and how to correct one.

## Where you work

Read the merged code from Phases 1 to 4 and `research/plan-sources.md`. Publish with the `docs.write` workflow to project PROJ. Write no files in the repository.

## Content

- Sources: models.dev hourly sync for models and prices; the code seed for plans and harness bindings; the bundled brand manifest for logos and the developer fallback.
- The evidence rule (D01) and the rename rule (D02).
- How to correct a plan: edit `sdk/src/ai-catalog/seed/plans.ts` with a quoted source, run the seed tests.

## Done when

The page is published and linked in your report.

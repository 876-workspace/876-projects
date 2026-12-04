# Write the statistics and insights docs

Issue: PROJ-310 · Plan: Projects statistics and insights, Phase 7 · Worker: Gemini Neon when quota returns, otherwise Gemini Hydrogen or Codex Luna

## Objective

Short, task-first docs pages in 876 Projects for people and agents who add or read statistics. Write them from the merged code, not from the plan.

## Sources (read these files on `main` after the delivery merges)

- `sdk/src/metrics/` (contracts, period resolution, registry definitions)
- `apps/api/src/modules/statistics/` (routes, access, runners)
- `sdk/src/resources/metrics.ts`
- `src/design-system/insights/`
- My Work: `apps/api/src/modules/calendar/calendar.service.ts` (`getMyWork`) and `src/features/projects/components/my-work-sections.tsx`

## Pages

1. **Metrics in 876 Projects.** What a metric is; snapshot vs flow; scopes; value encoding (integer strings, percent in basis points, duration in seconds); the definitions and query endpoints with one request and response example; error codes (`metrics/invalid-request`, `metrics/module-disabled`, `metrics/forbidden`, `metrics/nothing-to-measure`); a table of every registered metric with its inclusion rule.
2. **Add a metric.** Steps: define it in the registry, write the runner, add tests (including the unavailable case), and use it in an insight. One worked example.
3. **Insight tiles.** Each component in one paragraph with its props, the six states and when to use each, plus visual rules (tones, zero summaries, no nested cards).
4. **My Work.** What each section contains and how agent work is found through runs.

## Requirements

- Stripe-style: task-first headings, short paragraphs, code samples that compile, tables for reference.
- Publish with the `docs.write` workflow to project PROJ. Follow the writing standard (`.agents/rules/projects/writing.md`) and titles (`.agents/rules/projects/titles.md`).
- No docs files in the repository.

## Deliverables

`plans/projects-insights/reports/07-statistics-and-insights-docs.md`: the page titles and IDs published, and anything in the code that didn't match this Brief.

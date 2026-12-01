# Console design system and dashboard layouts in 876 Projects

Issue: PROJ-242. Earlier partial port: PROJ-185 (commit `e85edc6e`).

## Summary

The owner asked, on 2026-12-01, to copy Console's design system into 876 Projects and to take layout ideas from a reference video. They chose a full replace, asked for the scattered filters on list pages to go, and asked for "the best parts from all" of the video's layouts.

Projects has a partial copy of Console's design system in `src/design-system/`. It wraps it in about 40 Projects-only components (`projects-button`, `projects-table`, `projects-frame` and others) that 587 files import. About 60 Console modules are missing and the shared token files have drifted. This plan copies Console's `src/design-system/` in full, moves every screen onto it, and deletes the wrappers. It then redesigns the run, list, report and fleet screens after the video.

The source of truth is `/root/projects/876/apps/console/src/design-system/` and `/root/projects/876/apps/console/DESIGN.md` at commit `51596fa5e`.

## Decisions

- [Full replace without a compatibility layer](decisions/D01-full-replace.md)
- [Projects keeps its own copy of the design system](decisions/D02-projects-owns-its-copy.md)
- [Video layouts follow Console tokens and real data](decisions/D03-video-layouts-follow-console-rules.md)
- [Worker routing for this delivery](decisions/D04-worker-routing.md)

## Phases

1. Phase 1: Console theme and tokens. Brief [01-console-theme-and-tokens.md](briefs/01-console-theme-and-tokens.md)
2. Phase 2: Console primitives, forms and overlays. Brief [02-primitives-forms-and-overlays.md](briefs/02-primitives-forms-and-overlays.md)
3. Phase 3: Console data, layout and navigation modules. Brief [03-data-layout-and-navigation.md](briefs/03-data-layout-and-navigation.md)
4. Phase 4: Agent timeline on Run and Execution detail. Brief [04-agent-timeline.md](briefs/04-agent-timeline.md)
5. Phase 5: Grid view for Runs and Issues. Brief [05-grid-view.md](briefs/05-grid-view.md)
6. Phase 6: Report and fleet usage dashboards. Brief [06-report-and-usage-dashboards.md](briefs/06-report-and-usage-dashboards.md)
7. Phase 7: Fleet queue rota and week calendar. Brief [07-rota-and-week-calendar.md](briefs/07-rota-and-week-calendar.md)
8. Phase 8: Design system and layout documentation. Brief [08-documentation.md](briefs/08-documentation.md)

Phases 1 to 3 run in order. Phase 3 also replaces the scattered filters on list pages with one toolbar and a chip row. Phases 4 to 7 depend on Phase 3 and touch disjoint feature folders, but still run one at a time (D04).

## Risks

- **Size.** Phases 2 and 3 touch most of the 587 importing files. A worker that runs out of quota mid-phase leaves a half-migrated tree. Each Brief asks for an interrupted report listing which folders are done, and the next run continues from it.
- **Missing shared modules.** Console imports `@876/core/utils`, `@876/ui/*`, `@876/personalization/views`, `@876/core/metrics/result` and `@876/core/dashboards/layout`. Projects has local stand-ins for some (`@/lib/utils`, `@/components/ui/*`) and none for others. Each Brief maps imports to Projects equivalents and copies a small module in only when no equivalent exists.
- **Data the video layouts assume.** The agent timeline needs per-step start and end times; the grid footer needs sums. Workers use only fields the Projects API already returns and list any missing field as a follow-up action. They don't invent values (Console rule 14).
- **Shared host memory.** Swap was full on 2026-12-01. Typecheck and tests go through `scripts/heavy.mjs`, and only one worker runs.

## Verification

Each phase, before review:

| Check | Command |
| --- | --- |
| Typecheck | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Web tests, scoped to changed folders | `pnpm test:web <paths>` |
| No wrapper imports left (after Phase 3) | `grep -rE "design-system/[a-z]+/projects-" src` returns nothing |
| Screens render | Playwright screenshots of the changed pages, light and dark, desktop and phone |

The full `pnpm test` runs once before the pull request merges.
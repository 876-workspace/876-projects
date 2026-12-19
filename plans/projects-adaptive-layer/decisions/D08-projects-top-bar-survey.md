# Every Projects route gets a top-bar configuration from a survey

## Context

Console classified every route by the phone top-bar slots it needs (CON-158, `research/phone-top-bar-survey.md` in the Console plan) before moving pages. Projects has different routes: issues, goals, plans, runs, agents, fleet, my work, inbox, docs, reports and settings, with a global add button, phone search and a usage ring (PROJ-869).

## Decision

Phase 3 writes `plans/projects-adaptive-layer/research/phone-top-bar-survey.md`: every route under `src/app/(app)` with its top-bar configuration (root, drill-down, record, form, search), its actions and its status slot. Projects-specific configurations go in `src/design-system/adaptive/shell/projects-top-bars.ts` (D03). The usage ring sits in the status slot of the top bar, which fixes PROJ-869.

## Consequences

Phases 4 to 6 take each page's configuration from the survey. PROJ-869 closes with Phase 3.

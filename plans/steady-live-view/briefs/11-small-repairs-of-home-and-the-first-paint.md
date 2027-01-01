# Small repairs of Home and the first paint

## Objective

The small faults around the live view and the first seconds of the app are gone.

## Scope

The files in the table, and nothing beside them.

## Current code

| Issue | Fault | Where |
| --- | --- | --- |
| PROJ-1737 | Home says "1 agents" and counts only orchestrators | `ActiveProjects` in `src/features/home/home-dashboard.tsx` |
| PROJ-1724 | One saved theme per device, also for a person with two organizations. A theme chosen before the frame has loaded is undone at the next load | `src/components/ui/lib/page-background.ts`, `theme.tsx`, `theme-script.tsx` |
| PROJ-1714 | A custom accent colour comes after the first paint | `src/components/shell/personal-theme-bridge.tsx` |
| PROJ-1715 | The placeholder of the top bar button is hidden by a style | `src/components/shell/frame-skeleton.tsx`, `adaptive.css` |
| PROJ-1706 | The owner sees the navigation bar too high while Home loads, in the installed app on an iPhone. It did not happen in Chromium | `frame-skeleton.tsx`, `adaptive.css` |
| PROJ-1718 | The Fleet page calls a Rex session "T3 thread" and shows its internal id | `src/features/fleet/machine-agents.tsx`, `t3-thread-link.tsx` |
| PROJ-1703, PROJ-1739 | 11 import errors and 4 errors of the React rules in ESLint | `src/features/layouts`, `src/ai/catalog/deprecation-banner.tsx` |

## Target design

1. Home counts orchestrators at work and `agent_counts.running`, with the right singular.
2. The remembered theme is kept per organization. The script reads the one of the organization that opens, from the cookie or address it already has; without one, the last one used. A choice made early is saved and stays.
3. The accent is remembered with the theme and applied by the script.
4. PROJ-1706: run WebKit in the installed display mode with a bottom inset, with a page that scrolls and one that does not. If you cannot show the fault, write what you tried and change nothing.
5. The Fleet page shows no internal id, and names T3 only for T3.
6. The layout editor uses `src/design-system`. Its look stays as close as the design system allows.

## Tests to write

- Two organizations with different themes: the first paint of each is right.
- A choice made before the frame has loaded is still there after a reload.
- The count on Home with one orchestrator and two workers.

## Checks

The typecheck of each changed package, ESLint on the changed files, and the tests named here. Write real numbers in the report, also of failures.

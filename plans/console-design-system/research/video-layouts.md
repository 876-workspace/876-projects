# Reference video layouts

## Objective

Record what the owner's reference video (4.4 s, 2520x2160, uploaded 2026-12-01) shows, so workers can design from it. Frames are in `frames/`.

## Findings

| Frame | Layout | Parts worth taking | Projects screen |
| --- | --- | --- | --- |
| `f01.png` | Agent run detail (dark) | Title row with status pill and actions (Replay, Share, overflow); meta line (run id, trigger, time, agent count, tokens); **agent timeline** with one lane per agent, model under the agent name, coloured bars per step, hatched waiting, legend, speed control and a "now" marker; hover card on a step (name, result, duration, tokens, cost, Retry); lower left: step list with check or cross icons, durations, expandable code, inline Approve and Deny; lower right: model stats card (first token, speed, output, cost, split bar) and context-window card | `runs/[runId]`, `runs/executions/[executionId]` |
| `f03.png` | Week calendar with event popover | All-day band; coloured event blocks with left edge; current-time line; popover with tags, time, guests, tabs (Details, AI summary, Notes), summary card, Agreed/Open/Goal rows, linked-record chips, RSVP row | `calendar`, `calendar/events/[eventId]` |
| `f05.png` | Grid view of runs (light) | Top tabs per table; left list of saved views (grid, board, calendar, roadmap); toolbar (Hide fields, Filter, Group, Sort, Color, Share); numbered rows with agent chips, status pills, dates, durations, cost, tokens, approver avatars; footer with record count, average and sums; field-config popover | `runs`, `issues/(list)`, project Issues |
| `f07.png` | On-call rota | Lanes by role across a week with person blocks, "on call now" marker, current-time line, coverage bar, pages strip; load table with inline bars and trend; swaps list with Approve; right rail with escalation steps, next handoffs and an hour-by-day heatmap | `fleet/queue` (machines and workers as lanes), `fleet` |
| `f09.png` | API overview dashboard | Breadcrumb, environment pill, date range, Export; filter chips; KPI strip with deltas; area trend chart with tooltip and event marker; three ranked lists with inline bars and tabs; sidebar saved views; sidebar sparkline footer | `reports/*`, `fleet/usage`, `runs` summary |

Shared patterns across all five: a compact sidebar with search and a count beside each item, saved views in the sidebar, a breadcrumb title row with status pill and right-aligned actions, filter chips under the title, and dense cards with a quiet title and a right-aligned control.

## Limitations

The video is 4.4 seconds long. Frames were taken at 2 per second; interactions between frames weren't seen.

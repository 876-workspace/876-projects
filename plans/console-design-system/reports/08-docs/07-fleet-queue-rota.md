---
unitKey: "ui-surface:./fleet/queue-rota"
kind: "ui-surface"
project: "PROJ"
title: "Fleet queue rota"
sidebarLabel: "Fleet queue rota"
summary: "Track live worker placement across fleet machines, inspect memory and account load, and follow admission-policy queue order."
confidence: "observed"
sources:
  - path: "src/app/(app)/fleet/queue/page.tsx"
  - path: "src/features/fleet/queue-page.tsx"
  - path: "src/features/fleet/queue-rota-model.ts"
  - path: "src/features/fleet/queue-rota-timeline.tsx"
  - path: "src/features/fleet/queue-load-table.tsx"
  - path: "src/features/fleet/queue-admission-rail.tsx"
fields:
  sidebarLabel: "Fleet queue rota"
  purpose: "Shows which fleet machines are running or holding worker executions across a UTC day or week, how heavily each machine and provider account is loaded, and why queued requests are waiting in admission order."
  route: "/fleet/queue (src/app/(app)/fleet/queue/page.tsx)"
  audience:
    - "Operators and organization members with access to Fleet status and execution boards"
  regions:
    - name: "Machine timeline rota"
      shows: "One horizontal lane per enrolled machine with packed worker execution blocks across running, queued, blocked, recovering and finished states, hatched waiting blocks, pink current-time hairline with UTC pill, Day or Week scale switch, navigation buttons and a fleet memory capacity bar below the lanes."
    - name: "Fleet load table"
      shows: "Compact tabbed table beneath the rota comparing By machine metrics (memory meter, running, waiting, finished, reserved memory and pressure) and By account metrics (quota meter, window and reset countdown, status, machines and requests)."
    - name: "Admission order and queue rail"
      shows: "Right-hand 320px rail displaying the four numbered admission policy gates with live waiting badges, followed by the ordered request list showing running workers first and waiting requests with queue numbers and wait reasons."
  actions:
    - control: "Day and Week scale toggle"
      does: "Switches the machine rota between a 24-hour UTC day window and a 7-day UTC week window."
      feature: "ui-surface:./fleet/queue-rota"
    - control: "Previous, Today and Next buttons"
      does: "Shifts the UTC timeline anchor backward, forward or back to the present window."
      feature: "ui-surface:./fleet/queue-rota"
    - control: "Worker block click"
      does: "Opens an anchored inspector popover showing state badge, UTC start and finish times, duration, memory reservation, account, orchestrator, wait reason and links to Execution, Run and Issue."
      feature: "ui-surface:./fleet/queue-rota"
    - control: "By machine and By account table switch"
      does: "Switches the lower Fleet load table between per-machine memory load and per-account quota load."
      feature: "ui-surface:./fleet/queue-rota"
  states:
    - state: "Active queue with running and waiting workers"
      shows: "Solid blue running blocks, solid green finished blocks, diagonal-hatched amber queued or pink blocked blocks, live pink current-time hairline, highlighted active admission gates and numbered waiting queue items."
    - state: "Empty queue"
      shows: "Renders a single card empty state explaining that requests appear from the moment an orchestrator asks for a worker until completion."
    - state: "Live refresh failure"
      shows: "Displays a negative alert banner above the rota while preserving the last successful execution board snapshot."
    - state: "Phone viewport"
      shows: "Collapses horizontal machine lanes into a vertical per-machine card list and stacks the load table and admission rail below."
---

## What it is for

The Fleet Queue screen turns raw machine heartbeats, active agent sessions and queued execution requests into an operational rota. Use it to see which workers are occupying each machine, verify real memory headroom and account quota pressure, and diagnose which admission gate is holding a queued worker launch.

Only fields returned by the Fleet and execution-board endpoints are rendered. Elements without backing API fields—such as hourly heatmaps, shift-swap lists or explicit per-machine worker slot caps—are omitted rather than approximated with placeholder values.

## Layout

On extra-large desktop screens (`xl` and wider), Fleet Queue uses a two-column layout (`minmax(0,1fr)` left workspace paired with a `320px` right rail); on smaller screens the rail stacks underneath.

1. **Machine timeline rota (left top)**: shows one horizontal lane per machine (combining machines reported on the execution board and fleet status). Overlapping worker blocks pack cleanly into stacked tracks inside each lane. Solid tones indicate active or completed runs (`blue` for running, `green` for finished); diagonal hatch stripes mark waiting or disrupted blocks (`amber` for queued, `pink` for blocked, plus recovering states). A pink vertical hairline and UTC clock pill mark the live time when the active window includes now. Directly under the lanes, a summary capacity bar shows real fleet memory usage (`used / total GB` and online machine count).
2. **Fleet load table (left bottom)**: compact Console table with inline meter bars and a segmented switch between **By machine** (memory percentage used, running, waiting, finished, reserved memory and pressure) and **By account** (quota percentage used, active window with reset countdown, status, machines and request counts).
3. **Admission order and queue rail (right)**: top card lists the four numbered admission gates (`Fair share`, `Work gates`, `Machine capacity`, `Memory fit & aging`), highlighting each gate that is holding waiting requests with an amber count pill. The card below lists running workers first, followed by waiting requests numbered in FIFO admission order along with their wait reasons.

## Actions

- **Change window scale**: switch between `Day` and `Week` using the segmented control in the rota header.
- **Step across dates**: use `Previous`, `Today` and `Next` to inspect earlier or upcoming UTC windows.
- **Inspect a worker block**: select any block on desktop or phone to open a popover showing its label, state badge, machine, UTC start/end time, duration, reserved memory, provider account, orchestrator ID, wait reason (if waiting) and direct links to its Execution, Run and Issue pages.
- **Switch load dimensions**: toggle `By machine` and `By account` in the Fleet load card header when account telemetry is available.

## States

- **Live polling and error recovery**: the screen polls the execution board and fleet status snapshots automatically; if a poll fails or requires re-authentication, a negative callout banner warns that the view shows the last available requests without clearing the screen.
- **Zero activity**: when no machines have activity in the window and no requests are queued, the screen shows a single centered empty state card.
- **Phone layout**: below `48rem`, the horizontal machine tracks switch to a vertical per-machine list displaying each machine's state badge and tappable worker block rows, and the load table collapses using Console's phone table rules.
- **Screen-reader summary**: the rota includes a visually hidden table summarising every machine lane and worker block timing for assistive technology.

## How it's built

### Route and feature components

| File | Responsibility |
| --- | --- |
| `src/app/(app)/fleet/queue/page.tsx` | Server route fetching `projects.delivery.machines.executionBoard`, `projects.delivery.fleet.retrieve` and `projects.agentSessions.list({ state: 'all', limit: 100 })` in parallel |
| `src/features/fleet/queue-page.tsx` | `QueuePage`: live snapshot polling (`useLiveSnapshot` on `fetchBoard` and `fetchFleet`), `Day`/`Week` scale and UTC anchor state, and two-column `xl:grid-cols-[minmax(0,1fr)_320px]` composition |
| `src/features/fleet/queue-rota-model.ts` | Pure UTC projection (`buildQueueRotaModel`, `resolveQueueAnchor`, `shiftQueueAnchor`): deduplicates blocks across `ExecutionBoard`, `FleetStatus` and `AgentSession`, packs non-overlapping lane tracks, aggregates fleet memory capacity, builds `machineLoad` / `accountLoad` rows, maps waiting reasons onto the four admission steps matching `execution-request.policy.ts` and assigns FIFO queue positions |
| `src/features/fleet/queue-rota-timeline.tsx` | `QueueRotaTimeline`: desktop horizontal lanes, `.ds-hatch` stripes on queued/blocked/recovering blocks, Console `Popover` inspector (`BlockPopoverBody`), pink current-time line, capacity meter strip, `<SrTable>` and `md:hidden` vertical phone lane list |
| `src/features/fleet/queue-load-table.tsx` | `QueueLoadTable`: Console `Card`, `SegmentedControl` (`By machine` / `By account`) and compact `Table` with inline `.ds-meter` bars (`role="meter"`) |
| `src/features/fleet/queue-admission-rail.tsx` | `QueueAdmissionRail`: numbered 4-step admission policy card (`data-testid="admission-step"`) and ordered queue list preserving `data-testid="queue-row"` and `data-testid="queue-reason"` |

### Projects API data boundaries

- `FleetStatus` machines report `heavyStats.daily` (daily totals rather than hourly buckets) and do not expose `maxWorkers` slot caps or worker swap requests; the rota therefore displays real memory utilization (`used / total GB`) and online machine counts and omits hourly heatmaps and swap cards per decision D03.

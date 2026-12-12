---
unitKey: "ui-surface:./runs/agent-timeline"
kind: "ui-surface"
project: "PROJ"
title: "Run and Execution agent timeline"
sidebarLabel: "Agent timeline"
summary: "Inspect multi-agent run lanes, step output, decisions and token usage across Run detail and Execution detail screens."
confidence: "observed"
sources:
  - path: "src/app/(app)/runs/[runId]/page.tsx"
  - path: "src/app/(app)/runs/executions/[executionId]/page.tsx"
  - path: "src/features/delivery/components/timeline/run-timeline-workspace.tsx"
  - path: "src/features/delivery/components/timeline/agent-timeline.tsx"
  - path: "src/features/delivery/components/timeline/timeline-header.tsx"
  - path: "src/features/delivery/components/timeline/timeline-step-list.tsx"
  - path: "src/features/delivery/components/timeline/timeline-usage-card.tsx"
  - path: "src/features/delivery/components/timeline/timeline-model.ts"
fields:
  sidebarLabel: "Agent timeline"
  purpose: "Visualizes a multi-agent Run or single Execution as parallel execution lanes over time alongside step output, reports, Decisions and real token usage. Readers can trace delegation order, spot waiting or failed spans and review open Decisions without switching screens."
  route: "/runs/[runId] and /runs/executions/[executionId] (src/app/(app)/runs/[runId]/page.tsx, src/app/(app)/runs/executions/[executionId]/page.tsx)"
  audience:
    - "Authenticated organization members with access to Projects delivery runs and executions"
    - "Editors with issue edit permissions for accepting or rejecting proposed Decisions inline"
  regions:
    - name: "Title row and metadata strip"
      shows: "Breadcrumb trail starting at Runs, record title with status pill, record actions, record identifier, trigger or Brief context, start timestamp, elapsed duration, agent count and recorded token or cost totals."
    - name: "Agent timeline"
      shows: "Full-width multi-lane Gantt view ordering the orchestrator first followed by child executions by start time, with harness and model labels, tone-coded step bars, hatched waiting or estimated spans, legend, time axis, live current-time marker, hover or focus inspector card and vertical lane fallback on phone."
    - name: "Step list panel"
      shows: "Left-hand column below the timeline displaying Steps, Reports and Decisions tabs for the selected lane, status icons, durations, expandable Markdown or code details, on-demand runtime trace loading and inline Decision review controls."
    - name: "Usage and record facts column"
      shows: "Right-hand column below the timeline displaying model attribution, input, output and cost figures, a segmented token distribution bar, multi-model summary and Run or Execution fact cards."
  actions:
    - control: "Lane row or timeline bar"
      does: "Selects an execution lane and highlights the corresponding row in the lower Step list."
      feature: "ui-surface:./runs/agent-timeline"
    - control: "Timeline bar hover, focus or keyboard arrows"
      does: "Opens the anchored inspector card with timing, tokens, cost and an Execution link; arrow keys move across bars and lanes while Escape closes the card."
      feature: "ui-surface:./runs/agent-timeline"
    - control: "Steps, Reports and Decisions tabs"
      does: "Switches the left workspace list between execution steps, execution reports and Run decisions."
      feature: "ui-surface:./runs/agent-timeline"
    - control: "Load runtime trace button"
      does: "Fetches per-execution runtime items on demand on Run detail without delaying initial page load."
      feature: "ui-surface:./runs/agent-timeline"
    - control: "Accept or Reject Decision buttons"
      does: "Submits a Decision review directly from the Decisions tab for editors with issue edit permission."
      feature: "ui-surface:./runs/agent-timeline"
  states:
    - state: "Live run"
      shows: "Active bars stay open-ended with hatched estimated shading and a live Now indicator pill pinned on the time axis without colliding with adjacent ticks."
    - state: "Completed or failed run"
      shows: "Closed bars with exact elapsed durations, tone-coded outcomes (green for completed, pink for failed, amber for waiting) and recorded usage totals where captured."
    - state: "Sparse or missing step timings"
      shows: "Unassigned timed steps and tasks project onto the orchestrator lane; lanes without granular item spans display a hatched fallback execution bar marked as estimated."
    - state: "No recorded usage or context data"
      shows: "Token and cost figures appear only when returned by Projects usage or runtime APIs; context-window breakdowns are omitted rather than filled with placeholder values."
    - state: "Phone viewport"
      shows: "Horizontal timeline lanes collapse into a vertical list of selectable lane cards with stacked bar items, and the lower two-column workspace stacks vertically."
---

## What it is for

The Run detail and Execution detail screens turn a multi-agent delivery run into a scannable execution timeline. Use them to follow how an orchestrator delegated work across worker sessions, inspect individual step outputs and reports, review open Decisions inline and verify real model token and cost attribution.

Every figure comes directly from existing Projects delivery and runtime records. Metrics that Projects does not store—such as live context-window occupancy, first-token latency or replay playback controls—are intentionally omitted rather than mocked.

## Layout

Both screens share the same three-part layout on Console card and surface tokens:

1. **Title row and metadata strip**: starts with a Runs breadcrumb, the Run or Execution title, a tone-coded status pill and existing record actions aligned to the right. Underneath, a tabular metadata line lists the record identifier, trigger or Brief context, UTC start timestamp, elapsed duration, agent count and recorded token and cost totals.
2. **Full-width Agent timeline**: renders one horizontal lane per execution—the orchestrator first, followed by child executions sorted by start time—with harness and model labels beneath each lane title. Solid tone-coded bars mark observed steps, tasks and runtime items; diagonal hatch stripes indicate queued waiting windows, open live spans or estimated fallback spans. Active runs show a live Now marker on the axis.
3. **Two-column lower workspace**: below the timeline on desktop (`lg` and wider), the left column lists steps, reports and Decisions for the selected lane while the right column pairs a Usage breakdown card (model attribution, Input/Output/Cost KPIs and a colour-coded segmented token bar) with the record's verification and metadata facts. Below desktop width, the two columns stack and the timeline switches to vertical lane cards.

## Actions

- **Select a lane or bar**: clicking a lane or any bar updates the lower Step list to that execution and highlights the matching row.
- **Inspect a bar**: hovering or focusing a bar opens an anchored inspector card showing the item name, result, duration, recorded tokens, cost and a direct link to the Execution screen.
- **Keyboard navigation**: use `ArrowLeft` and `ArrowRight` to move across bars in a lane, `ArrowUp` and `ArrowDown` to move between lanes, `Enter` or `Space` to select a bar and `Escape` to dismiss the inspector card while returning focus to the bar button.
- **Switch step list views**: toggle between `Steps`, `Reports` and `Decisions` in the left panel, expand rows to read Markdown descriptions or tool attributes, and select `Load runtime trace` on Run detail to fetch granular runtime items on demand for a lane.
- **Review Decisions inline**: users with edit permission can accept or reject proposed non-Git Decisions directly inside the `Decisions` tab.
- **Run and Execution actions**: Run detail exposes `Change Tour`, lifecycle retry and finalization controls; Execution detail links directly back to the parent Run and linked Issue.

## States

- **Active vs terminal runs**: active runs display the live Now hairline and hatch open spans; terminal runs lock the axis to the final finish timestamp.
- **Waiting and estimated spans**: queued periods before execution start, declared waits, orchestrator gaps during active child executions and fallback spans without per-step timestamps use diagonal hatch stripes so readers distinguish estimates and waits from completed work.
- **Usage scoping**: Execution detail avoids displaying multi-agent Run totals in its single-execution header strip; when only Run-level usage exists, the right-column card labels it explicitly as Run usage.
- **Screen-reader accessibility**: both the Agent timeline and the Usage segmented bar include visually hidden tabular equivalents so assistive technology reads every lane, bar timing and token split cleanly.

## How it's built

### Routes and components

| File | Responsibility |
| --- | --- |
| `src/app/(app)/runs/[runId]/page.tsx` & `src/features/delivery/components/run-detail-data.tsx` | Server route and data wrapper for Run detail (`RunOverviewPanel`, `RunDetailSections`, `RunFinalization` using Console `NativeSelect`) |
| `src/app/(app)/runs/executions/[executionId]/page.tsx` & `src/features/delivery/components/execution-detail-data.tsx` | Server route and data wrapper for Execution detail |
| `src/features/delivery/components/timeline/timeline-header.tsx` | `TimelineHeader`: `PageHeader`, `PageTitle`, `Badge variant="pill"`, breadcrumbs and tabular meta strip |
| `src/features/delivery/components/timeline/agent-timeline.tsx` | `AgentTimeline`: multi-lane horizontal tracks, `.ds-hatch` waiting/estimated styling, anchored hover/focus card, keyboard handlers, `<SrTable>` and phone lane list |
| `src/features/delivery/components/timeline/run-timeline-workspace.tsx` | `RunTimelineWorkspace`: coordinates selected lane/bar state, `TimelineStepList` and `TimelineUsageCard` |
| `src/features/delivery/components/timeline/timeline-step-list.tsx` | `TimelineStepList`: `SegmentedControl` (`steps` / `reports` / `decisions`), expandable output, lazy `runtime.timeline` loader and `InlineDecisionRow` (`deliveryClient.reviewDecision`, gated on `issues.edit`) |
| `src/features/delivery/components/timeline/timeline-usage-card.tsx` | `TimelineUsageCard`: model attribution (`AiBrandIcon`), Input/Output/Cost KPIs, five-tone segmented token bar (`blue`, `violet`, `teal`, `green`, `amber`) and `<SrTable>` |
| `src/features/delivery/components/timeline/timeline-model.ts` | Pure projection (`buildAgentTimelineData`, `buildUsageBreakdown`, `summarizeUsageTotals`): orders orchestrator first, projects unassigned timed `RunTask`/`RunStep` rows onto the root lane and restricts hatching strictly to waiting or estimated spans |

### Projects API data sources

- `src/features/delivery/lib/load-run-detail.ts` and `src/features/delivery/lib/load-execution-detail.ts` read existing `projects.delivery.runs.retrieve`, `executions.list`, `steps.list`, `tasks.list`, `briefs.retrieve`, `decisions.list`, `projects.delivery.usage.summary` (`groupBy: 'model'`), `projects.runtime.taskRollups` and `projects.runtime.timeline`.
- Run detail loads per-execution `runtime.timeline` on demand to avoid N+1 fetches; Execution detail loads its own runtime timeline server-side.
- Context-window usage, `firstTokenMs` (TTFT), `tokensPerSecond` and per-bar retry endpoints do not exist in the Projects API and are omitted per decision D03.

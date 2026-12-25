# Independent Home sections in Projects

Issue: PROJ-1196 · Report: `plans/instant-app-loading/reports/06-home-sections-in-projects.md`

## Objective

Each part of Home appears as soon as its own data arrives, and one slow or failed part never holds back or removes another.

## Scope

Repository `876-workspace/876-projects`.

- `src/app/(app)/page.tsx`, `src/app/(app)/_components/home-data.tsx`
- `src/features/home/` and its tests
- `src/features/insights/dashboard-data.tsx` (only if it waits for all tiles)

## Check first

`HomeData` awaits the chosen dashboard, then five reads together, then the live sessions, inside one Suspense boundary. `HomeDashboard` takes all results as props.

## Requirements

### 1. Start everything early

`HomePage` keeps `requireAppPermission('dashboard.view')` first. After it, start the chosen-dashboard read and the default Home reads. The default reads are wasted only when a dashboard is chosen, so start them after the choice is known if `loadHomeDashboard` can be answered from the frame request of Phase 3 without another round. If it cannot, start both and note the extra reads in the report.

### 2. One boundary per section

| Section | Read | While loading | On failure | When empty |
| --- | --- | --- | --- | --- |
| Personal metrics | headline metrics for the person | tile skeletons, same height | the tiles say "Unavailable" | zeros are shown as zeros |
| Agent metrics | running, queued, failed today | tile skeletons | as above | zeros |
| My Work | `myWork.retrieve` | three rows | the section's notice with Try again | existing empty text |
| Projects | home dashboard snapshot | rows | section notice | existing empty text |
| Recently completed | same snapshot | rows | section notice | existing empty text |
| Live agents | `agentSessions.list` | rows | existing error state | existing empty text |

- Two sections share the snapshot: pass one promise to both.
- Live sessions start with the others, not after them.
- `HomeDashboard` becomes a layout with slots. Client parts that need `initialNow` or `initialSessions` get them from their own section.
- Each section has an error boundary that keeps the rest of Home in place. Use `FailureNotice`.
- Never show a failed read as zero or empty.

### 3. Skeleton

Split `HomeSkeleton` into the section skeletons, and build the whole one used by the route list and the stored shell from the same parts. The grid must not move as sections arrive.

### 4. Chosen dashboard

`DashboardData` follows the same rule: tiles load on their own. If it already does, add the test and leave it.

## Constraints

- Same figures, same order, same permissions. Nothing new on the page.
- Attach a `.catch` to every started promise.

## Tests

- For each section: the others render while it is pending, and when it fails.
- Live sessions are requested before the other reads finish.
- The snapshot is requested once.
- A person who may not see completed work or agents: those reads are not made.

## Verification

- `pnpm exec vitest run --config vitest.config.ts "src/app/(app)/page" "src/app/(app)/_components" src/features/home src/features/insights`
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json`

## Acceptance criteria

- [ ] Every section has its own loading, empty and error state.
- [ ] No section waits for another.

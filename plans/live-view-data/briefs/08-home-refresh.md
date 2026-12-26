# Home refresh

## Objective

Home stops loading itself again at every refresh of its agent card. Nothing looks different.

Read `../guidance/02-worker-setup.md` first: where to work, what you may run and what other workers hold. This phase needs no other phase.

## Scope

| File | Change |
| --- | --- |
| `src/features/home/home-dashboard.tsx` | The refresh |
| `src/features/home/use-home-reload.ts` | New: when Home reloads |
| `src/app/(app)/_components/home-data.tsx` | The session read starts with the others |
| The tests beside these files | |

Read `../research/02-what-home-and-the-live-view-load.md`. For any change to Next.js behaviour, read the matching guide in `node_modules/next/dist/docs/`.

## Current behaviour

- `fetchSnapshot` in `src/features/home/home-dashboard.tsx:358` calls `router.refresh()` at line 370 after each good answer: at once when the page opens, every 60 seconds, and at each return to the tab. Each call repeats every read of Home, with one of about 4 seconds.
- `src/app/(app)/_components/home-data.tsx:86` starts the session list only after the five other reads have ended.

## Requirements

- Remove `router.refresh()` from `fetchSnapshot`, with its dependency.
- Reload Home when the tab becomes visible again, or the window gets the focus, and its data is older than 5 minutes. The age counts from the last time the server sent the page's data: a new `initialNow`, or the mount when that is null. The two events arrive together, so start at most one reload for them. While a reload runs, start no second one; if it brings no new data, wait 5 minutes before the next.
- Put this in a small hook, `src/features/home/use-home-reload.ts`, so that it can be tested with a fake clock.
- The card keeps its own refresh of 60 seconds and its request `/api/agent-sessions?state=live&limit=5`.
- In `home-data.tsx`, the session list joins the `Promise.all`. The rule for who gets it stays.

After this the headline figures no longer change every minute on an open page. Issue PROJ-1381 accepts that.

## Constraints

- No visual change: no class, text, order or spacing.

## Out of scope

The Agents page, a new card, the live records, the slow Home snapshot (PROJ-1383), and loading the sections of Home one by one (PROJ-1196).

## Verification

Tests to write or change:

- `use-home-reload.test.tsx`: a return after 4 minutes does nothing; after 6 minutes one reload for both events; no reload while the page stays open.
- `home-dashboard.test.tsx:100`: this test expects the refresh that is the defect. Replace it: a good answer of the agent card does not call `refresh`. `// Regression: PROJ-1381, Home loaded itself again every minute`.
- `home-data.test.tsx`: the session list starts before the other reads have ended.

Commands: `pnpm exec vitest run` with these files. Do not run the typecheck of the web app on hz-main: the orchestrator runs it on powerhouse.

## Deliverables

The code, the tests, and `plans/live-view-data/reports/08-home-refresh.md`.

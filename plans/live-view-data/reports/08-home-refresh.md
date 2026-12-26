# Home refresh written

## Summary

A good answer of the agent card no longer reloads Home. Home now reloads on a return to the tab or window when its data is more than 5 minutes old. The changed test files, ESLint and Prettier pass. The web typecheck was not run and nothing is committed.

## Changes

- `fetchSnapshot` no longer calls `router.refresh()`. The card keeps its 60 second poll and its request.
- `useHomeReload` reloads on `visibilitychange` and `focus`. Its one timestamp restarts at the mount, at a new `initialNow` and when it starts a reload, so two events start one reload and a reload that brings nothing new is not repeated for 5 minutes. It counts in browser time.
- `home-data.tsx` passes the time of the server render to the hook. The review replaced a first version that read the slow Home snapshot only for its time.
- No class, text, order or spacing changed.
- Changeset: `.changeset/home-reload-on-return.md`, patch for `@876/projects-app`.

## Changed files

- `src/features/home/use-home-reload.ts` and `use-home-reload.test.tsx` (new)
- `src/features/home/live-agents.tsx`
- `src/app/(app)/_components/home-data.tsx`, `home-data.test.tsx`
- `src/features/home/home-dashboard.test.tsx`

## Verification

| Check | Result |
| --- | --- |
| `pnpm exec vitest run` with `use-home-reload.test.tsx`, `home-dashboard.test.tsx`, `home-data.test.tsx` and `agents-page.runs.test.tsx` | 19 passed |
| The old `router.refresh()` put back | The new test in `home-dashboard.test.tsx` failed, as expected |
| The session read made to wait for the snapshot | The new test in `home-data.test.tsx` failed, as expected |
| ESLint and Prettier on the changed files | No errors |
| Web typecheck | Not run: the Brief leaves it to the orchestrator, on powerhouse |
| Build and browser check | Not run |

## Deviations

- The poll and its `router.refresh()` had moved from `home-dashboard.tsx` to `live-agents.tsx`. `home-dashboard.tsx` is unchanged.
- The reads had moved from `home-data.tsx` to `createHomeReads` in `home-tiles.tsx`. `seed()` already starts the session list together with the snapshot, and no tile waits for another, so that requirement needed only its test.
- The hook is mounted once for the default Home, for every user, not inside the poll. The poll runs only with delivery access.
- The file also exports `HomeReload`, the component that calls the hook from the server page.

## Known limitations

- A dashboard chosen in place of the Home layout does not reload on a return. It had no refresh before this change either.
- After a back or forward navigation that shows a stored page, the age counts from the mount, not from the earlier server answer.

## Follow-up actions

- The orchestrator: run the web typecheck on powerhouse.
- At release, check in the network panel that only `/api/agent-sessions` repeats while Home stays open.
- No 876 session was started or updated: this worker is a sub-agent.

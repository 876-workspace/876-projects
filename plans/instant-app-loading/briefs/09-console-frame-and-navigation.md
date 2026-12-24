# Streamed frame and navigation feedback in Console

Issue: CON-233 · Report: `plans/instant-app-loading/reports/09-console-frame-and-navigation.md`

## Objective

Console's first bytes carry its themed frame skeleton, a tapped destination answers at once, and access is still confirmed before any protected content. Follow D04, D05 and D06.

## Scope

Repository `876-workspace/876`.

- `apps/console/src/app/layout.tsx`, `src/app/(app)/layout.tsx`, `src/app/(app)/@sidebar/`, `src/app/(app)/@mobilenav/`
- `apps/console/src/components/shell/`
- `apps/console/src/lib/auth/guards.ts` (read order only), `src/lib/features`
- `apps/console/src/instrumentation-client.ts`, `apps/console/worker.ts` (new), `wrangler.jsonc` (`main` only)
- `loading.tsx` files that need the shared skeleton

## Check first

- `ConsoleRootLayout` awaits `requireSession('/')`, then five reads together, then `loadOptionalActivity` when the live log widget is on.
- Console already has 92 `loading.tsx` files and streams Home. The gap is the frame, and the wait before a `loading.tsx` can show.
- List signed-in pages and layouts with no guard of their own (`requireSession`, `requireConsoleAccount`, permission guards), as in Phase 2. Console is an operator tool: fix every page that relied on the layout before streaming anything.
- If the application resilience work (CORE-161) has changed the shell, keep its behaviour.

## Requirements

### 1. Frame

- The root layout gets `FirstPaintStyle` with Console's page background. The saved Look attributes stay on `<html>`.
- `ConsoleRootLayout` checks for the session cookie without a network call, using the cookie name `@876/auth` uses. No cookie: the existing sign-in redirect with its return address.
- It then streams `ConsoleFrameSkeleton` and renders a `SignedInConsole` component inside Suspense with today's checks, unchanged. `@sidebar` and `@mobilenav` are parallel routes: they must also render only inside it. Check that each has its own guard, because React renders them beside the layout.
- `requireConsoleAccount` stays a wait. Start `getConsoleFeatures`, regional settings, environment and app identities with it, as now.
- Live activity becomes a promise read inside the widget. It must not hold the frame.
- Access that cannot be confirmed still goes to the access-unavailable page.

### 2. Reads

Record the rounds before the frame, as Phase 3 did. Console reads its own database for grants and Core for the account and staff membership. Start independent ones together. Do not keep any access answer between requests.

Phase 20 adds one Core request for an app's access answers. Use it where Console reads the account, memberships and permissions separately and the answers are the same. Console's own grants stay in its database and are still checked.

### 3. Navigation

- Build the route list from `nav-config.ts`, the app sidebar and the workspace sidebar. Reuse the existing skeletons and their column files.
- An app (`/apps/[slug]`), an organization (`/orgs/[slug]`), a user, and a workspace (`/workspace/[orgSlug]`) are records: moving between their tabs keeps the header and tabs, and uses the tab's own `loading.tsx`.
- Entering an app or workspace swaps the sidebar. The skeleton covers the content only; the sidebar changes when the route arrives.
- `useNavigationTarget()` drives the active item in the sidebar, dock and section row.
- Use `MainNavigationLink` in the sidebar, dock and More. Set `prefetch={false}` on record links in lists.
- Where a section has a `loading.tsx`, make it and the route list use one skeleton. Run `scripts/check-app-structure.mjs`.

### 4. Dropped connections

Use `@876/ui/connection-recovery` in Console's error pages, as Projects does, and add a `/api/client-errors` route with the same limits and fields.

### 5. Timing

Add `apps/console/worker.ts` with `withWorkerTiming`, point `main` at it, and add the new timings to Console's vitals. Console stores vitals through its own route; follow its schema. A database change is out of scope: if stored columns cannot hold the timings, log them and list the storage as a follow-up.

## Constraints

- No change to Console's adaptive design.
- No operator name, permission or organization in the skeleton.
- Never widen access when a read fails: Console refuses.

## Tests

- The Phase 2 layout tests for Console's cases: no cookie, no account, inactive staff, missing staff organization, unavailable, refused permission. `children`, `sidebar` and `mobilenav` never render before access.
- Live activity pending or failing: the frame renders.
- A page-guard test like Phase 2's, for pages and parallel routes.
- Route list covers every entry of the navigation config.
- Tab changes inside an app keep the header.

## Verification

- Console tests for the changed folders, its typecheck, `scripts/check-app-structure.mjs` and `scripts/check-rsc-boundaries.mjs`

## Acceptance criteria

- [ ] First bytes hold the themed frame skeleton.
- [ ] The tapped item is active at once; a matching skeleton shows after 80 ms when the page is not ready.
- [ ] Every page and parallel route has its own access check, enforced by a test.

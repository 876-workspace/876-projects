# Combined start-up reads in Projects

Issue: PROJ-1193 · Report: `plans/instant-app-loading/reports/03-start-up-reads-in-projects.md`

## Objective

The signed-in frame needs at most four rounds of reads, no read happens twice, and everything the frame needs from the Projects API comes in one request. Follow D08.

## Scope

Repository `876-workspace/876-projects`.

- `src/lib/auth/context.ts`, `src/lib/auth/access-context.ts`, `src/lib/clients/platform-app.ts`, `src/lib/teams/actor.ts`, `src/lib/triage/summary.ts`
- `src/app/(app)/_components/signed-in-frame.tsx`, `src/components/shell/shell.tsx`
- `apps/api/src/modules/app-frame/` (new) and its route registration
- `sdk/src/` (one resource, its types and tests)
- Tests beside each

## Check first

List every awaited network call from `AppLayout` to the rendered frame, in order, with the service it calls. On 2026-12-23 it was:

| Round | Read | Service |
| --- | --- | --- |
| 1 | Browser session (kept 30 s) | Projects API, then Core |
| 2 | User status | Core |
| 3 | Memberships | Core |
| 4 | Subscription | Core |
| 5 | Subscription again, for the app id | Core |
| 6 | App membership | Core |
| 7 | Organization members, to find the acting membership | Core |
| 8 | Module states; flags beside it | Projects; Core |
| 9 | Custom modules | Projects |
| 10 | Notifications, workspace identity | Projects |
| 11 | Teams | Projects |
| 12 | Triage count per team | Projects |
| 13 | Interaction preferences, personal theme | Projects |

Put your own list in the report, as the "before".

## Requirements

### 1. Order of reads in the web app

| Round | Reads started together |
| --- | --- |
| 1 | Session |
| 2 | User status, memberships |
| 3 | Subscription, flags, app membership when the app id is known, and the frame request |
| 4 | App membership, only when the app id was not known |

- `context.ts` starts `isAccountUsable` and `memberships.listRouting` together. Both results are still checked, in today's order.
- One `cache()` function reads the subscription for an organization. `context.ts` and `resolvePlatformAppId` both use it. The comment in `platform-app.ts` already claims this; make it true.
- Keep the app id in module memory after the first successful read, keyed by app slug and Core address. If app membership then answers "not found", clear it, read the subscription and try once more.
- `resolveTeamActorMembershipId` lists every member of the organization to find one. `memberships.listRouting` already returns the person's own membership with an `id`. Confirm in the Core route and provider that it is the same membership id. If it is, take it from the context and delete the list call. If it is not, keep the call and say so.
- An organization's data is requested only after the membership list confirms the person belongs to it.

### 2. One frame request

Projects API: `GET` route named after the existing organization routes, for example `/v1/organizations/:organizationId/app-frame`, in its own module with routes, controller, service, schemas and tests like its neighbours. It uses the same service credential and acting-person rules as the routes it combines.

```ts
type AppFrame = {
  modules: ModuleState[]                 // as modules.list returns today
  customModules: CustomModuleSummary[]   // as customModules.listModules returns today
  workspace: WorkspaceIdentity | null
  unreadNotificationCount: number
  triageTeams: { id: string; name: string; key: string; count: number }[]
  preferences: { interaction: StoredPreference | null; theme: StoredPreference | null }
}
```

- `modules` is required: if it fails, the request fails with today's error codes, including `projects/tenant-not-found`, so the web app can still create the tenant.
- Every other part fails alone: it returns its empty value and its name in `unavailable: string[]`. Never report a failed part as an empty success without naming it.
- Count unread notifications in the database. Today the web app reads the list and counts it. Count triage items with one grouped query, not one per team.
- Custom modules depend on the person's role keys. Pass them the way `service-with-roles` does today, or filter in the web app as today.
- Run the parts together. Measure the number of queries and put it in the report.

SDK: `projects.appFrame.retrieve(organizationId, { userId, actorMembershipId })`, following the existing resource pattern, with types exported from `contracts`.

Core has several routes this phase calls. Do not add a combined Core route here; list it as a follow-up if round 3 is still the longest.

### 3. Web app

`SignedInFrame` awaits rounds 1 to 4 for access. It takes `modules` from the frame request, because access needs them. The other parts are passed on as promises, as in Phase 2, now from the same request.

Page checks (`requireAppAccess` and the rest) use the same `cache()` functions, so a full load repeats nothing. An in-app move runs rounds 1 to 3 once.

Delete what is no longer called: the layout's separate reads and any helper left without a caller. Keep SDK methods that other clients use.

## Constraints

- No answer about access is kept between requests. The existing 30-second session answer is unchanged.
- No pending promise in module scope.
- Local identity takes the same path, without the Core reads it skips today.

## Tests

- A recorder around the clients asserts the rounds above for a full load, an in-app move and local identity.
- The subscription is read once for a full load.
- An unknown app id adds one round; a stale one recovers once and does not loop.
- User disabled, membership inactive, organization inactive: same result as today, although the reads now run together.
- API: another organization's id is refused; each optional part failing alone is named; the tenant-not-found code is kept; counts match the lists for the same data.
- Two organizations and two people: no value crosses over.

## Verification

- `pnpm exec vitest run --config vitest.config.ts src/lib/auth src/lib/clients src/lib/teams src/lib/triage "src/app/(app)/_components" src/components/shell`
- The API module's tests, and `pnpm --filter @876/projects-api typecheck`
- `pnpm --filter @876/projects typecheck` and the SDK resource's tests
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json`

## Acceptance criteria

- [ ] At most four rounds before the frame, proved by a test.
- [ ] No read is repeated in one request.
- [ ] The frame makes one Projects API request besides the session.
- [ ] Access results are the same as before for every case tested.

## Release note for the orchestrator

The API must be deployed before the web app.

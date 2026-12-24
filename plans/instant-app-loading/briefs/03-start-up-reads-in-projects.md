# Combined start-up reads in Projects

Issue: PROJ-1193 · Report: `plans/instant-app-loading/reports/03-start-up-reads-in-projects.md`

## Objective

The signed-in frame waits for the session and one access request. No read happens twice, and the optional parts of the frame come in one more request that nothing waits for. Follow D08.

## Corrected facts, 2026-12-24

Read `research/03-access-checks-and-database-connections.md` first. Where this section differs from the rest of the Brief, this section wins.

- Rounds 2 to 8 below do not go from the web app to Core. They go to the Projects API in Germany (`/v1/host/...`), which asks Core when it has no answer from the last 60 s. Each costs about 0.28 s before any work.
- `requireApiPermission` runs the same chain for every `/api/` route, so background requests are as slow as pages.
- Phase 20 gives Core one request with the person, memberships, subscription, app membership and flags.

So the target is: **one request for the session, one for access, and no other before the frame.** Both use the Projects API. Add the second as a host route beside its neighbours in `apps/api/src/modules/host-services/`:

```ts
// POST /v1/host/platform/access/start
type AccessStartArgs = { appSlug: string; preferredOrganizationId: string | null }
type AccessStart = {
  user: HostUser
  memberships: RoutingMembership[]
  organizationId: string | null
  subscription: HostSubscription | null
  membership: HostAppMembership | null
  features: { slug: string }[]
  modules: ModuleState[] | null
  modulesErrorCode: string | null     // keeps projects/tenant-not-found
}
```

- The provider calls Core's `appAccess.start` once with the person's own token. `modules` comes from the Projects database, read once the organization is known.
- `context.ts` and `access-context.ts` take their answers from this one `cache()` function. Their rules, order of checks and results do not move or change. `requireApiPermission` gets the same benefit without its own edit.
- The provider lives in `876-workspace/876` (`packages/projects-provider-876`). Change it there in the same phase, on a branch of that repository. The local identity provider answers the same route from its own tables.
- Do not cache this answer.
- The frame request in section 2 keeps the optional parts: custom modules, workspace, notification count, triage and preferences. It starts when the organization is known and never holds the frame. Take `modules` out of it.
- In section 1, only the subscription, app id and member list rules still matter, for callers outside the frame.

Acceptance criteria added:

- [ ] Before the frame, a full load makes two requests to the Projects API and none to Core.
- [ ] An `/api/` route makes the same two before its own work.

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

- [ ] The two requests above are proved by a test with recorded clients.
- [ ] No read is repeated in one request.
- [ ] The frame makes one Projects API request besides the session.
- [ ] Access results are the same as before for every case tested.

## Release note for the orchestrator

Order: Core with Phase 20, then the Projects API with the new provider, then the web app.

# App permission check in Core

Issue: CORE-194 · Report: `plans/instant-app-loading/reports/20-app-permission-check-in-core.md`

## Objective

Core answers "what may this person do in this app" in 300 ms or less at the median, and one request gives an app everything it must know about a person before it shows a page. Who may do what does not change.

## Scope

Repository `876-workspace/876`.

- `apps/api/src/modules/app-access/`: `app-access.service.ts`, `app-access.repository.ts`, controller, routes, schemas
- `apps/api/src/modules/features/features.service.ts`, `features.repository.ts`
- `apps/api/src/worker.ts`, `src/index.ts` (loading by area)
- The Core SDK resource for app access, and its types

## Check first

- `retrieveMyAppRuntimeMembership` calls `retrieveMyAppMembership`, then add-ons, modules and entitled modules, each awaited in order.
- `GET /organizations/:org_id/apps/:app_id/members/me` and `GET /features/evaluate` are separate requests from every app.
- Count the queries of both routes with Prisma's query events. Put the numbers in the report as the "before".

## Requirements

### 1. Permission check

| Round | Reads started together |
| --- | --- |
| 1 | the acting membership, the app, the entitlement |
| 2 | the assignment with its role, the permission catalog, group roles, active add-ons, modules, entitled modules |

- Evaluate the checks in today's order after each round, so the first failure and its error code are the same.
- Read modules once. `listModules` and `listEntitledModules` overlap: derive the second from the first where the data allows it.
- Never return data from round 2 when round 1 refuses.

### 2. One request for an app's start

Add `GET /apps/by-slug/:app_slug/access`, authenticated as the acting person, with an optional `organization_id`:

```ts
type AppAccess = {
  user: { id: string; status: string }
  memberships: RoutingMembership[]        // as memberships/listRouting returns today
  organization_id: string | null          // the one the rest describes
  subscription: AppSubscription | null    // as by-slug returns today
  membership: AppMembership | null        // as members/me returns today
  features: { slug: string }[]            // as features/evaluate returns today
}
```

- It calls the same services as the separate routes. It holds no rule of its own.
- `organization_id` is used only when the person has an active membership there. If not, choose as `getProjectsContextResult` does today: the session's organization, then the first active one.
- Flags that cannot be read return an empty list and `features_unavailable: true`. A failure in any other part fails the request, with that part's code.
- SDK: `appAccess.start(appSlug, { organizationId })`, following the neighbouring resource.

Projects uses it in Phase 3, Console in Phase 9 where it fits, and Invoice in Phase 11.

### 3. Starting Core

Core used 427 ms of CPU or more in a quarter of requests on 2026-12-24. Apply section 1 of `15-invoice-billing-crm-worker-start.md` to Core: profile the first request, load route groups when first used, and build schemas and API descriptions on first use. Middleware, authentication and permission order must be equal for every route, proved by a script that lists them before and after.

## Constraints

- No answer about access is kept between requests in this phase.
- Every existing route keeps its response.
- An ended session, a blocked person, an inactive membership and an unassigned app are refused exactly as today.

## Tests

- For each refusal case: same status and code from the separate routes, before and after, and from the new route.
- The new route's parts equal the separate routes' answers for the same person.
- Another organization's id gives no data about it.
- Query rounds: a recorder proves no more than two for the permission check.
- Two people and two organizations at once: nothing crosses over.

## Verification

- Core tests for `app-access`, `features`, `memberships` and `subscriptions`, the SDK tests, and both typechecks
- Queries and rounds before and after, in a table

## Acceptance criteria

- [ ] The permission check makes at most two rounds of reads.
- [ ] One request replaces five for an app's start.
- [ ] Every refusal is unchanged, proved by tests.
- [ ] Cold CPU for Core is under 300 ms, or the report shows what prevents it.

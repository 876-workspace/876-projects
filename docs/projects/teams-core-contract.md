# Core contracts for Projects Teams

Date: 2026-10-23. SDK adoption is implemented in this repository. The Core HTTP
service implementation is outside this checkout and must expose these contracts
before the affected Projects operations are enabled.

## Membership type

`GET /memberships` adds an authoritative `member_type: "member" | "guest"` to each
Membership row. This is an organization membership attribute, not an app role or
Team role. Existing SDK callers tolerate its absence for compatibility; Projects
classifies absent values as `unknown` and blocks ownership/membership creation
that requires a guest decision. No email, organization role, ID prefix or app
assignment may substitute for this value.

Core is responsible for its data migration and the default for existing
memberships. Projects does not write or duplicate this attribute.

Core must also register `projects.team.create` and
`projects.team.claim_ownership` in the Projects permission catalog. The recovery
permission is explicitly granted by Core; an organization-admin label alone is
not a recovery grant.

## Resource entitlements

The recommended read-only Core endpoint is:

```text
GET /organizations/:organization_id/apps/by-slug/:app_slug/resource-entitlements
```

Its response uses the normal Core `{data, error}` envelope:

```json
{
  "data": {
    "object": "app_resource_entitlements",
    "organization_id": "org_example",
    "app_slug": "876-projects",
    "entitlements": {
      "teams.max": 20,
      "teams.private": true,
      "teams.hierarchyDepth": 3,
      "teams.groupSync": true,
      "teams.perTeamPolicy": false,
      "teamspaces.private": false
    }
  },
  "error": null
}
```

Core computes grants from the existing billing/entitlement plane, including its
normal subscription and deny semantics. Projects does not infer them from a
plan name or feature flag. Numeric limits are nonnegative integers; `null`
explicitly means unlimited. A missing key is unavailable, never unlimited.
Boolean false and numeric zero must be preserved.

The client is available as `platform.appResourceEntitlements.retrieve()` and
`workspace.apps.resourceEntitlements.retrieve()`, both using Core service
credentials. Neither client exposes a resource-entitlement write operation.
Projects validates the organization, app, shape and `teams.max` at creation;
it serializes the limit check with creation under a Tenant lock. Retired Teams
count toward the limit so retirement cannot bypass billing limits. Reads,
retirement, restoration and membership management do not require a fresh limit
grant, preserving existing data on downgrade. Base application access still
requires a valid assignment.

A missing endpoint, missing `teams.max`, malformed response or upstream failure
blocks Team creation. Tests inject a typed resolver; production uses the Core
adapter by default. `createApp({teamEntitlements})` can supply an alternative
adapter to the same shared Core entitlement authority.

## Group reconciliation

Group snapshots must be complete, tenant-bound, paginated and explicit about
availability. A failed read is never an empty Group. Fetch each Group once and
fan out the same snapshot to bindings. The current planner is additive with
respect to other sources: it adds/removes only the matching Group source,
never grants ownership or application access, and excludes guests/unknown types.
Durable events, reconciliation persistence and source writes remain later work.

Unbinding requires an explicit `remove_group_sourced` or `convert_to_direct`
choice and a preview of affected, retained, lost and converted memberships.

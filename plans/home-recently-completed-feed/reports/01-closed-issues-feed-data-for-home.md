# Closed issues feed data for Home

## Summary

Phase 1 candidate based on the plan commit `8e6af0cd9d68fff4c4f13d326c927689bff0e7b9`. This pull request targets the plan branch in the 876 workspace repository at the owner's direction. The tracking issue and plan import are not part of this draft. No migration was applied and nothing was deployed.

## Changes

- Adds the tenant-leading completion-time index. No new tables or live database writes.
- Adds the scoped `recentlyCompleted` projection. A rolling 24-hour SQL count is independent of the 200-close preview; both use one snapshot and the same tenant, project/team and live-record predicates. The preview rolls up adjacent closes into at most five rows.
- Derives Mine and My projects from verified viewer identity and the project roster, never the assignee query. The new query does not run without an established access scope.
- Uses the newest matching close event, breaking timestamp ties by ordinal. `delivery.run-closeout.ts` calls `advanceForDeliverySafely(..., 'done', { type: 'system', id: 'run-finalize' })`; the issue mutation writes the close event. Only that system event gets the fallback: latest completed execution assigned to the issue, or unassigned on the issue's own Run, finished by the close.
- Never shows unresolved raw actor IDs or email as a name. Unknown closers can contribute to total without contributing to either named category. Project-less visible issues have null project. Unknown actors and project-less issues are not grouped.

## Changed files

The index migration and `apps/api/prisma/schema/issue.prisma`; Home service, query, rollup, actor resolvers and focused tests in `apps/api/src/modules/home-dashboard/`; Home schema, resource and tests in `sdk/src/`; SDK changeset.

## Verification

- Isolated Vitest: 27 passed (exit 0). Runs actual Home service and grouping code with mocked dependencies, the new SQL in an in-memory PostgreSQL-compatible fixture, and the actual SDK contract and resource with synthetic transport.
- Repository database checker: baseline and candidate both exit 1 with the same 11 existing violations; zero added. The mirror main and plan tip share the checker/schema/migration inputs used for this comparison. No baseline changes.
- Native package suites, generated Prisma client typechecking, canonical branch CI and migration deployment were not run. The canonical checkout was unavailable.

## Deviations

The existing web loader still consumes `snapshot.recentWork`. This candidate leaves it working until Phase 2 changes consumers. Remove the legacy projection, fetch and any unused query flag as part of that switch; do not merge the two shapes as the final feature. Neither the new card nor the Issues sort was started.

## Known limitations

Verify the deployment branch and access through the actual HTTP route, run the scoped package checks, and review the query with realistic volume before marking ready. The fallback is attribution by nearest qualifying execution, not proof of who triggered an automated close. Create the tracking Issue and import the plan before starting the tracked execution.

# L06: client versions in use

**Trigger:** before the first raise of `MIN_CLIENT_VERSION`. D19 (I23). Text: `guidance/later.md` § L06.

## Do

1. In the client-compatibility middleware (Phase 03a), count requests per day by `(client name, version)` in an
   aggregate table `ClientVersionDaily (tenantId, day, clientName, version, count)`; no user or IP data.
2. `GET …/release-units/:unitId/client-versions?days=14` for units whose package is a client (`@876/projects`,
   `@876/projects-mcp`, `@876/agent-runtime`). Card "Active clients" on those unit pages.
3. Before raising `MIN_CLIENT_VERSION`, `release_status` for the API unit shows how many requests in 14 days came from
   versions below the proposed minimum (input `proposedMinClientVersion`).

## Tests

Counting, retention (delete rows older than 90 days in the existing retention job), query.

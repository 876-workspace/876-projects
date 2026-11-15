# Phase 06b: release API and SDK

**Worker:** Codex Sol high. **Branch:** `feature/releases-and-shared-rules` after 06a. Read `00-shared-rules.md` first.

## Read first

`apps/api/src/modules/releases/releases.routes.ts`, `.controller.ts`, `.schemas.ts`, `.serializers.ts`; the services 06a
added; `sdk/src/resources/releases.ts`, `sdk/src/types.ts` (release types), `apps/api/src/http/routes.ts:249`.

## Routes (under the existing Project prefix; the `/v0` cut is Phase 05, keep today's prefix)

| Method and path (relative to `/organizations/:organizationId/projects/:projectId`)                  | Permission                                               |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `GET /release-units`, `POST /release-units`, `GET/PATCH /release-units/:unitId`                     | view / edit                                              |
| `GET /release-units/:unitId/status` (pending, proposed version, consumers, current per environment) | view                                                     |
| `POST /release-units/:unitId/releases/prepare`                                                      | releases.manage                                          |
| `GET /releases`, `GET /releases/:releaseId` (with entries, deployments)                             | view                                                     |
| `PATCH /releases/:releaseId` (status, commit, tag, artifact, bill of materials, standards snapshot) | releases.manage; `released` needs releases.publish       |
| `POST /release-units/:unitId/change-entries`, `GET` (filter `unreleased`)                           | edit / view                                              |
| `POST /releases/:releaseId/deployments`, `PATCH /deployments/:deploymentId`                         | deployments.record; production needs deployments.promote |
| `GET /organizations/:organizationId/deployments/current` (organization "What's deployed")           | view on each Project returned                            |

Remove the old create/update shapes that do not carry a unit. Response fields: snake_case like the rest of the module.

## SDK

`sdk/src/resources/releases.ts` grows `releaseUnits`, `changeEntries`, `deployments` resources in the existing style;
zod schemas in `sdk/src/types.ts`; export from `sdk/src/index.ts`. Update `sdk/README.md` release section (short).

## Tests

Route tests for each permission and error code; SDK resource tests with the existing fetch-mock pattern.

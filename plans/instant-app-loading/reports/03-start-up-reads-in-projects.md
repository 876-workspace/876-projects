# Combined start-up reads in Projects

## Summary

Before the frame, a signed-in page and an `/api/` route now make two requests: the session and one access read. The optional parts of the frame come in one more request that nothing waits for.

The work is uncommitted on `feature/instant-app-loading-03-start-up-reads-in-projects`, in `876-projects` and in the `876` worktree for the hosted provider. Nothing is deployed, so no latency has been measured.

## Before

Waits from `AppLayout` to the rendered frame, in order, read from the code at the start of this phase:

| Round | Read                                                | Service                 |
| ----- | --------------------------------------------------- | ----------------------- |
| 1     | Browser session (kept 30 s)                         | Projects API, then Core |
| 2     | User status                                         | Core                    |
| 3     | Memberships                                         | Core                    |
| 4     | Subscription                                        | Core                    |
| 5     | Subscription again, for the app id                  | Core                    |
| 6     | App membership                                      | Core                    |
| 7     | Organization members, to find the acting membership | Core                    |
| 8     | Module states; flags beside them                    | Projects; Core          |
| 9     | Custom modules                                      | Projects                |
| 10    | Notifications and workspace identity                | Projects                |
| 11    | Teams                                               | Projects                |
| 12    | Triage count for each Team                          | Projects                |
| 13    | Interaction preferences and personal theme          | Projects                |

Rounds 2 to 7 went through the Projects API, which asked Core when it had no recent answer.

## After

| Round | Read                                              | Holds the frame |
| ----- | ------------------------------------------------- | --------------- |
| 1     | Session                                           | Yes             |
| 2     | `POST /v1/host/platform/access/start`             | Yes             |
| 3     | `GET /v1/organizations/:organizationId/app-frame` | No              |

A first entry into a new organization still adds tenant creation and one module list, as before.

## Changes

| Requirement        | What changed                                                                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One access read    | New host route `access/start`. `context.ts`, `access-context.ts` and `actor.ts` answer from it                                                           |
| Once per request   | `request-scope.ts` keeps the answer on Next's per-request store, because React's `cache()` holds nothing in route handlers. The session read uses it too |
| Identity providers | Local provider answers from its tables. Hosted provider calls Core's `appAccess.start` once with the person's token                                      |
| Frame request      | New API module `app-frame`, SDK `projects.appFrame.retrieve`                                                                                             |
| Frame not held     | `shell-frame.tsx` shows the shell at once and fills the optional values when the promise answers                                                         |
| Team actor         | Taken from the person's routing membership. Core builds that id and the member list's id from the same `Membership` row                                  |
| Removed            | `platform-app.ts`, `clients/account.ts`, `resolveEnabledFeatures` and its test                                                                           |

## Query counts

Measured with local identity against a disposable Postgres 18 database, two Teams with triage on:

| Read                                    | SQL queries                    |
| --------------------------------------- | ------------------------------ |
| One `app-frame` request                 | 34                             |
| The eight separate requests it replaces | 181                            |
| Triage counts inside the frame          | 1 grouped query for both Teams |
| One `access/start` request              | 16                             |

The script also showed that the frame's custom modules, workspace identity, unread count, triage counts and both preferences equal what the existing routes answer for the same data. The script was temporary and is not in the repository.

## Verification

| Command or check                                                                                                  | Result                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vitest run` on `src/lib/auth`, `clients`, `teams`, `triage`, `src/app/(app)/_components`, `src/components/shell` | 28 files, 160 tests passed                                                                                                                                |
| `vitest run` on `src/app src/lib src/features src/components`                                                     | 4399 passed, 4 failed in `docs-bulk-actions.test.tsx` while other suites ran beside it. The file passes alone, 11 of 11, and imports nothing changed here |
| API: full `vitest run`                                                                                            | 668 files passed, 69 skipped; 6869 tests passed, 634 skipped (database suites)                                                                            |
| SDK: full `vitest run`                                                                                            | 249 files, 2041 tests passed                                                                                                                              |
| Hosted provider: `pnpm test`, `pnpm typecheck`                                                                    | 98 tests passed; typecheck passed                                                                                                                         |
| `pnpm --filter @876/projects-api typecheck`, SDK `typecheck`                                                      | Passed with an 8 GB heap. The API ran out of memory at 4 GB                                                                                               |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json`                                  | Passed                                                                                                                                                    |
| `eslint` on changed files                                                                                         | 0 errors. One warning in `routes.ts` on an unused import that was there before                                                                            |
| `prettier` on changed files                                                                                       | Six files were already unformatted and were left so; no new differences                                                                                   |
| API and `next dev` with local identity: signed-in `/`, `/issues`, `/api/teams`                                    | Each starts with the session and one `access/start` in the API's request log. `/service-tokens` appears once per web server process                       |
| Headless Chromium on the same servers                                                                             | Triage link and "Notifications (3)" appear after the frame                                                                                                |
| `next build`, OpenNext Workers build                                                                              | Not run                                                                                                                                                   |
| Hosted identity against a running Core                                                                            | Not run                                                                                                                                                   |

Acceptance: the two requests are proved by `start-up-reads.test.ts`, which records `fetch` under the real clients for a full load, a next request, an API route and local identity.

## Deviations

- `signed-in-frame.tsx` does not exist yet, because Phase 2 follows this phase. The frame is still the body of `layout.tsx`.
- Optional values reach client components through one context, not `use()` inside Suspense boundaries. Phase 2 can change this when it adds the skeletons.
- `AccessStart.user` is `{ id, status }`, not `HostUser`: Core's start answers only those. A banned or suspended person is now refused by Core's session check and sent to sign in again.
- `AccessStart` also carries `featuresUnavailable`, so a flag outage is still reported.
- Nothing calls the subscription or app id reads any more, so the app id memory and its retry rule were not needed.
- `requireApiPermission` did need an edit, to keep 503 for an outage and 401 for a refused session.
- Edits outside the listed scope: session, reauth and redirect helpers; the onboarding, register, sign-in completion and workspace link pages; the Teams, triage, notification, tenant and preference API modules; the local identity provider; `sdk/public-exports.json`; the hosted provider in `876`.

## Behaviour that differs

- A failed permission read used to show the shell with "Access could not be verified". The whole access read now fails, so the page goes to `/unavailable` and an API route answers 503.
- A failed subscription read used to count as no subscription. It is now an outage.
- A token refused within two minutes of being issued goes to `/unavailable`.
- Core now runs the permission check for every organization at start, including blocked ones. An error there shows as unavailable instead of the no-access page.
- The workspace name, badges, custom module links, personal theme and interaction preferences appear after the frame. The usage ring stays hidden until the preference is known.
- The unread count is no longer capped at the newest 100 for people who can see every project.

## Known limitations

- Release order matters: Core with Phase 20, then the Projects API with the new provider, then the web app. A web app deployed first sends every page to `/unavailable`. An API without the new provider fails `access/start`.
- On a full load of the theme and interaction settings pages, that preference is still read once more by the page itself.
- An in-app move to `/triage` reads the whole frame to get its Team counts.
- With hosted identity the frame request verifies the person with Core again. It does not hold the frame.
- `Sidebar` logs a React "unique key" warning. It also appears with `Sidebar` rendered directly, so this phase did not cause it.

## Follow-up actions

- Publish the documentation pages that `docs.check` lists as open on the Run: endpoint, permissions, integration, SDK method, feature and overview pages.
- After deployment, time `access/start` and `app-frame` with hosted identity. If the frame request is long, consider a combined Core route for it.
- The sidebar key warning needs its own fix.

# Projects access banner: report

## Outcome

Cause found and fixed in the web app. A signed-in `/` request no longer shows
"Access could not be verified". If Core rejects the session, the web sends the
user to the sign-in form.

The 401 cause is a stale session. It is not a bad key, scope, issuer or
entitlement.

The user must sign in once more on the phone. I could not simulate a live
signed-in session, because that needs the user's credentials. I did simulate a
stale cookie, so the "returns 200 for `app-memberships/me/retrieve`" criterion
is not observed.

## Evidence for the 401 cause

- The 401s on `/v1/host/account/app-memberships/me/retrieve` and
  `/v1/host/workspace/members/list` come from Core, not from the Projects API.
  They are the API relaying Core's answer to the user's bearer token.
- Core logs show `auth.bearer.rejected`, `reason: session_not_live`, for
  `GET /organizations/<org>/apps/<876-projects>/members/me` and
  `GET /organizations/<org>/members`. Both used the `876-projects-api` key, so
  the key, service token, issuer and audience are accepted.
- The bearer token's signature verified. Only the `sid` session check failed.
- Core's `sessions` table (read-only) has no session created after
  2026-11-08 00:03 UTC, and no `sign-in` event in `auth_attempts` after that.
  The Projects cookie on the phone therefore points to a session that is not in
  this database or is not live.
- Other apps' sessions for the same user (Invoice, Console) are live, and their
  calls returned 200 in the same minute.
- The user is assigned to the app: `app_assignments` has an active row for
  `rap_3b51...` (876 Projects) in org `org_fa2c...`, and the membership is an
  active `super-admin`. No Core data change was needed.
- Request-shape check: with the web's key and a bad token, the API returns
  `{"code":"auth/invalid-token"}`. That is the code the web now handles.

I did not find why the phone has a cookie for a session Core does not have.
The Core logs available (about 1 hour) do not cover the sign-in. The likely
cause is a sign-in made while Core pointed at different database state.

## Defect fixed

Before the fix, the web treated `auth/invalid-token` as an access outage and
showed the banner with an empty page. `/login` also redirected a user with that
cookie back to the app, so they could not reach the sign-in form to replace it.

Fix (Community PR, merged):
- `src/app/(app)/layout.tsx` redirects to `/login?reauth=1` when the access
  result is `unavailable` with code `auth/invalid-token`.
- `src/app/login/page.tsx` skips the signed-in redirect when `reauth` is set.
- New `src/lib/auth/reauth.ts` holds the `REAUTH_PARAM` constant.

## Files changed

Community (`/root/projects/876-projects`):
- `src/app/(app)/layout.tsx`
- `src/app/login/page.tsx`
- `src/lib/auth/reauth.ts` (new)

Monorepo (`/root/wt-vercel-876`):
- `projects/pin.json` (Community commit bumped to `8a059367...`)

No env vars, Core data or other projects were changed.

## PRs and merge commits

| Repo | PR | Merge commit |
| --- | --- | --- |
| 876-workspace/876-projects | https://github.com/876-workspace/876-projects/pull/117 | `8a059367f81d0002fa8399ef66587aa4fab6f478` |
| 876-workspace/876 | https://github.com/876-workspace/876/pull/949 | `d337e13c8` |

## Deploys

Two web deploys were made. The first failed at upload (Error, 812 ms) and
served nothing. The prebuilt output had absolute symlinks into
`.projects-source/<sha>/.vercel/output`, and Vercel rejected them
("`_global-error.func` is not a valid symlink"). I rewrote them as relative
symlinks in the `.vercel` copy and redeployed.

- Live: https://876-projects-1y9fn6df0-efesto1.vercel.app, aliased to
  https://876-projects.vercel.app (production, Ready).
- `876-projects-api` was not redeployed.

## Verification

| Command | Result | Status |
| --- | --- | --- |
| `vercel logs` for `876-projects-api` and `876-api` | 401 from Core, `session_not_live` | observed |
| Core `sessions` and `auth_attempts` queried read-only | no session or sign-in after 2026-11-08 | observed |
| Probe of `/v1/host/account/app-memberships/me/retrieve` with a bad token | `auth/invalid-token` | observed |
| `node --test scripts/*.test.mjs` in the monorepo | 62 pass, 0 fail | observed |
| `vercel deploy --prebuilt` web, first attempt | Error (symlink) | observed |
| `vercel deploy --prebuilt` web, second attempt | Ready | observed |
| `curl` of `/login` and `/login?reauth=1` | 200 and 200 | observed |
| Sealed stale-token cookie (offline, same secret) on `/` | 307 to `/login?reauth=1` | observed |
| Same cookie on `/login` | 307 to `/` | observed |
| Same cookie on `/login?reauth=1` | 200, Sign in form | observed |
| `app-memberships/me/retrieve` returns 200 for a live session | not run, needs a real sign-in | not run |
| Type-check and unit tests for the Community change | not run (host cannot type-check the web app) | not run |
| Banner gone on the phone | not run, user must sign in again | not run |

## Left open

- The user opens https://876-projects.vercel.app, which now lands on the sign-in
  form, and signs in. Then confirm the app loads. If a fresh session still gets
  401 from `members/me`, read the new Core log line for its `reason`.
- Why the phone holds a cookie for an unknown session is not established.
- Other callers (settings/users layout, `api-permission.ts`, route handlers)
  still show an outage message for `auth/invalid-token`. They are not
  redirected. Consider handling the code in `resolveAccessContext` itself.
- No unit test was added for the redirect.

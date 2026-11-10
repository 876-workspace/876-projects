# Login loop in Projects and Console: report (2026-11-10)

## Outcome

Root cause found and fixed with an env change plus one redeploy of Core (`876-api`). The user must retest a real social sign-in; I could not complete one.

## Root cause

Core (`876-api`) had no `SESSION_COOKIE_SECRET` or `WORKOS_COOKIE_PASSWORD`, and `IS_PRODUCTION` is not set. In `apps/api/src/config/index.ts` that selects the dev fallback `dev-only-session-cookie-secret-change-before-production`. Core sealed the session cookie with the dev secret. Console, Projects and 876-app all hold the shared 32-char secret (sha256 prefix 3eb1bd4399), so each app's `/callback` and its `hasEstablishedSession` check rejected the cookie. The result was a redirect to `/login`.

Evidence:
- Core log for `POST /auth/callback`: status 200 and `sign-in succeeded`. That is only possible because the dev fallback made the secret non-empty.
- `vercel env ls` for Core listed no cookie secret. App projects had the same secret hash on all three.
- Cookie attributes were not the problem: Core has no `DEVICE_COOKIE_DOMAIN`, `COOKIE_SECURE=true`, and the apps copy `Set-Cookie` as-is.

## Change

- Core project `prj_Ei38prOTVVTIQ82Y3yMpRopOgdd2`, production env: added `SESSION_COOKIE_SECRET` and `WORKOS_COOKIE_PASSWORD` (both sensitive, copied byte for byte from the app value) and `SESSION_COOKIE_NAME=876-session`.
- Redeployed Core once with `vercel redeploy` of the latest deployment (same source, new env): `https://876-5hf0udqk0-efesto1.vercel.app`, aliased to `https://876-api.vercel.app`. Deploys used: 1 of 5.
- No code, PRs, databases or other projects touched. No Core data written. Existing cookies issued under the dev secret are invalid, which is expected.

## Verification

| Command | Result | Status |
| --- | --- | --- |
| Compare sha256 of `SESSION_COOKIE_SECRET` across console, web, app | All equal (3eb1bd4399) | observed |
| `GET https://876-api.vercel.app/auth/session` with a probe cookie HMAC-signed using the shared secret | 200, payload accepted | observed |
| Same with a wrongly signed cookie | 401 `auth/invalid-session` | observed |
| Real social sign-in then `/callback` then app page | Not possible from this host | not run |

The first check proves Core now verifies cookies with the secret the apps use. Since the apps verify with the same HMAC code and secret, a cookie Core seals now will be accepted by them.

## Open

- User must retest sign-in on Projects and Console. Clear the 876-session cookie first if the old one persists.
- Recommend setting `IS_PRODUCTION=true` on Core so a missing secret fails loudly instead of falling back to the dev secret. Not done, since its other effects were not reviewed.
- The Projects "Access could not be verified" banner from the earlier task may share this cause. Recheck after retest.

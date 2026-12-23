# Redirected sign-in in Projects web

Phase 3 · D04 · repository 876-projects

## Objective

Projects web sends people to the sign-in page its identity provider names, and back, when the provider says so; with local identity it keeps its own form.

## Context

This phase is in the 876-projects repository, which is open source. Write no 876 names, URLs or slugs into it. The identity provider owns the answers; Projects only follows them.

Our deployment runs `IDENTITY_PROVIDER=876`. Its API forwards every `/auth/*` call to `providers.identity.proxyAuth` (`apps/api/src/modules/host-services/auth.routes.ts`), and the 876 provider sends it to Core with Projects' key and the enterprise realm. Two of Core's endpoints, reachable today through that forwarding, give everything this phase needs. After CORE-183 Phase 1 they are:

- `GET /auth/sign-in-config` → `{ data: { object: 'sign_in_config', experience: 'app_page' | 'redirect' | 'both', redirect: { clientId, issuer, authorizationEndpoint } | null, … }, error }`. `redirect` is null when the app signs people in on its own page.
- `POST /auth/redirect/session` with `{ code, redirect_uri, code_verifier }` → sets the session cookie, like a password sign-in.

With local identity, `GET /api/auth/*` answers 404 today (`src/app/api/auth/[...path]/route.ts`).

## Current code

- `src/app/login/page.tsx`: local identity shows `Auth` (own form, optional generic OIDC); otherwise `EmbeddedAuth` (`src/app/login/_components/embedded-auth.tsx`), which calls `/api/auth/*`.
- `src/app/callback/route.ts`: social and generic OIDC landing; reuse its helpers (`requestUrl`, `setsSessionCookie`, return-to cookie, `AUTH_CALLBACK_ERROR_PARAM`).
- `src/app/api/auth/oidc/start/route.ts`, `src/lib/auth/oidc.ts`: the generic OIDC flow for local identity; a model for state and PKCE handling.
- `sdk/src/shared/core/auth/return-to.ts`, `callback-error.ts`.

## Requirements

1. **Sign-in config.** A server helper `loadRedirectSignIn()` in `src/lib/auth/` calls `GET /api/auth/sign-in-config` through the same server-side client the login page uses for other `/api/auth` calls, with a 5 s timeout. It returns `{ experience, redirect }`, or `{ experience: 'app_page', redirect: null }` on a 404, a failure or a missing `redirect`. Local identity never calls it.
2. **Start route.** `GET /auth/start?returnTo=&mode=sign-up` (`src/app/auth/start/route.ts`): when `redirect` is null, go to `/login?returnTo=`. Otherwise create a state and a PKCE verifier, keep them with the return path in an HttpOnly, Secure (outside localhost), SameSite=Lax cookie for 10 minutes, and redirect to `authorizationEndpoint` with `client_id`, `redirect_uri` (this origin + `/auth/callback`), `response_type=code`, `scope=openid profile email`, `state`, `code_challenge`, `code_challenge_method=S256`, and `prompt=create` for `mode=sign-up`. Use Web Crypto. `Cache-Control: no-store`.
3. **Return route.** `GET /auth/callback`: find the transaction by `state`; reject an `iss` that is not the config's `issuer` (RFC 9207); map `error=access_denied` to the cancelled message; post the code, `redirect_uri` and verifier to `/api/auth/redirect/session`; copy the session cookie onto the response; clear the transaction; go to the return path. A missing transaction with a live session goes to `/`; otherwise to `/login` with the callback error. A repeated request (phones) must not fail when the first one worked.
4. **Login page.** For non-local identity: `redirect` → redirect to `/auth/start?returnTo=`; `both` → `EmbeddedAuth` plus a "Continue with single sign-on" link to `/auth/start` (use the app name the config returns if the component has one: "Continue with <app>"); `app_page` → today's form. After a sign-out, an error, or `?reauth`, a `redirect` app shows only the link, so signing out does not sign the person straight back in. Local identity: unchanged.
5. **Sign-out.** After sign-out, set a short-lived cookie the login page reads, as in requirement 4, and send `prompt=select_account` on the next start.
6. **Tests.** Start route (redirect, app page, sign-up prompt, cookie flags), return route (success with cookie copied, wrong `iss`, cancelled, unknown state with and without a session, repeat), login page for each experience and for local identity. Mock `/api/auth/*`; no real network.
7. **Docs.** The repository's README section on authentication: one paragraph saying an identity provider can send people to its own sign-in page, and that local identity keeps the form.

## Verification

The repository's tests, typecheck and lint for the web app and SDK packages you touch (read `package.json` for names). Build the web app once.

## Deliverables

PR into 876-projects `main`: `feat(auth): follow the identity provider's redirected sign-in`, report at `plans/redirected-sign-in/reports/03-redirected-sign-in-in-projects-web.md` in 876-projects; the orchestrator updates the runbook.

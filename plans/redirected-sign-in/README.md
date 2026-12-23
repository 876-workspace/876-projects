# Redirected sign-in in Projects web

Phase 3 of the redirected sign-in plan, Issue CORE-183. The full plan, Decisions and runbook live in the 876 repository at `plans/redirected-sign-in/` on branch `feature/redirected-sign-in`; this folder holds only what this repository's phase needs.

## What this phase does

Projects web learns to follow its identity provider: when the provider says people sign in on its own sign-in page, `/login` sends them there through `/auth/start` and takes them back at `/auth/callback`. With local identity nothing changes. The repository stays provider-neutral: no 876 names, URLs or slugs in code.

## Decision that applies here

The identity provider owns the answer (CORE-183 D04). Projects asks `GET /api/auth/sign-in-config` and finishes with `POST /api/auth/redirect/session`; the API already forwards every `/auth/*` call to the identity provider. Local identity answers 404, so the open-source build keeps its own form and its generic OIDC option.

## Files

- `briefs/00-worker-rules.md`: rules for every phase. The branch rule for this repository: `feature/redirected-sign-in` from `main`, PR into `main`.
- `briefs/03-redirected-sign-in-in-projects-web.md`: the Brief.
- `reports/`: the phase report.

# Handoff: finish the hosted identity fix and redeploy the Projects API

You are continuing a session that set up 876 production on a new Vercel account. This document contains the full context. Read all of it before acting. Use Claude Code tools; Sonnet, medium effort.

## Background (what the session did)

**Hosting.**
- Vercel team `efesto1` (`VERCEL_ORG_ID=team_JHgRpXBsU4355rwHGBXbHMHm`) is on Hobby: daily crons only, and a daily limit on uploaded files.
- The CLI is logged in. The saved default team is stale, so always pass `--scope efesto1`.
- The user wants Vercel usage kept to a minimum: no needless redeploys and no remote builds for Projects.

**Projects created and deployed** (all `https://<name>.vercel.app`):

| Name | What it is |
| --- | --- |
| `876-api` | Core |
| `876-billing-api` | Billing |
| `876-storage-api` | Storage, FastAPI |
| `876-app` | consumer app; owns `/login` |
| `876-console` | Console |
| `876-invoice` | Invoice |
| `876-projects` | Projects web, prebuilt |
| `876-projects-api` | Projects API, prebuilt; id `prj_3SgBfO9wHPjdn6lWU9KW126wqmv3` |

All of them return 200 on `/health` or `/login`.

**Environment and data.**
- Env vars and newly minted live `API_876_SECRET_KEY`s are already set on every project. Do not change env.
- Databases are reused: Neon for Core, Billing, Console and Storage, and Supabase for Projects.
- The Projects migrations are applied. A backup is at `/root/backups/projects-supabase-2026-11-10.dump`.

**Editions.**
- **Projects Cloud** is 876-hosted and uses 876 providers: identity, entitlements, flags, billing and storage. Work and Time stay `local` for now, by the user's choice.
- It is built from the monorepo runner. The pinned Community source (`projects/pin.json`, commit `e4a1e112…`) is checked out in `/root/wt-vercel-876/.projects-source/current`, and `packages/projects-hosted` is substituted in at build time.
- **Projects Community** is the separate public repo with self-configured providers.

**Prebuilt deploy pipeline** (merged in monorepo #945, #946, #947): `node apps/projects/scripts/vercel.mjs build api|web`, run from `/root/wt-vercel-876`. It builds locally into `.projects-source/current/.vercel/output`, and keeps a copy in `.vercel-api` or `.vercel-web`. It prints this deploy command:

```bash
cd /root/wt-vercel-876/.projects-source/current && rm -rf .vercel && cp -a .vercel-api .vercel && \
VERCEL_ORG_ID=team_JHgRpXBsU4355rwHGBXbHMHm VERCEL_PROJECT_ID=prj_3SgBfO9wHPjdn6lWU9KW126wqmv3 \
vercel deploy --prebuilt --prod --yes --archive=tgz --scope efesto1
```

Always use `--archive=tgz` to stay under the Hobby file-upload limit.

**MCP.**
- The harnesses claude, claude2, agy, agy2 and agy3 all run `/root/.local/bin/876-projects-mcp`. That wrapper uses `/root/projects/876-projects/mcp` (rebuilt from main).
- They share `/root/.config/876/credentials.json`, which now points at `https://876-projects-api.vercel.app`, and `mcp/.env`.

## The bug you are fixing

`876-projects-api` returns `/health` 200, but every authenticated route returns 500. The Vercel logs show:

```
TypeError: Cannot read properties of undefined (reading 'authorize')
  at authorizeAnyProjectsScope (apps/api/src/http/scoped-auth.ts)
```

**Cause.** Community's `getServiceAuthenticator()` returns `providers.identity.serviceAuthenticator`. That member was added to the `IdentityProvider` contract in `sdk/src/types/providers.ts:167` when the 876 providers left Community (#111). The hosted `identity876` (`packages/projects-hosted/src/providers/identity/876.ts`) never implemented it. It is typed against a stale local copy of the contract, `identity/types.ts`.

## State of the fix

The work is uncommitted in monorepo worktree `/root/wt-vercel-876`, on branch `fix/hosted-service-authenticator`, which was created from `origin/main`. Run `git status` and `git diff` there first.

1. **Already done:** `identity/876.ts` has a lazy getter `get serviceAuthenticator() { return getScopedAuthenticator('projects') }`, with an import from `../core/service-auth/scoped.js`.
2. **Already done:** `identity/types.ts` has `readonly serviceAuthenticator: import('@876/projects/providers').ProviderServiceAuthenticator`.
3. **Already done:** the new test `identity/876.contract.test.ts` asserts that `identity876.serviceAuthenticator.authorize` is a function. Hosted tests pass: 1447.
4. **Maybe done:** the interrupted step. `packages/projects-hosted/src/guidance-admin.test.ts`, around line 58, has an `input` fixture for `client.create` that lacks the fields the current SDK requires. Add `ownerId: null, locked: false, protected: false, sourceMode: 'projects' as const, sourceRepositoryId: null, sourcePath: null, sourceRevision: null, sourceChecksum: null, sourceSyncedAt: null`, unless they are already there.

## Do, in order

1. Finish step 4. Then in `packages/projects-hosted` run:
   - `NODE_OPTIONS=--max-old-space-size=5000 npx tsc --noEmit -p tsconfig.json`, which must report 0 errors;
   - `pnpm -s test`, which must pass.
2. Check that the other hosted providers are not missing contract members. Compare every provider interface in Community `/root/projects/876-projects/sdk/src/types/providers.ts` with the objects exported from `packages/projects-hosted/src/providers/entry.ts`, member by member. Fix any gap the same way, and add an assertion for it to the contract test.
3. Commit with a message like `fix(projects-hosted): implement serviceAuthenticator on the 876 identity provider`. Do not add AI attribution lines. Then push, open a PR to `main` with `gh pr create`, and merge it with `gh pr merge --merge --admin`. The user authorized merging.
4. Run `node apps/projects/scripts/vercel.mjs build api` from `/root/wt-vercel-876`. The host has 7.7 GB of RAM plus swap, and the build takes about 1.5 minutes.
5. Deploy once with the command above.
6. Verify each of the following and record its output:
   - `curl -s https://876-projects-api.vercel.app/health` returns 200.
   - An authenticated call works through the MCP. Pipe initialize, `notifications/initialized`, then `tools/call` with `preferences_resolve` and `{}` as JSON-RPC lines into `/root/.local/bin/876-projects-mcp`. The result must not be `projects/internal-error`.
   - If something still fails, read the logs with `vercel logs https://876-projects-api.vercel.app --scope efesto1`, fix the cause in the hosted package, and redeploy. Do not redeploy more than three times in total. If it still fails after that, stop and report.
7. Do not touch the other seven projects, env vars, databases or DNS.

## Report

Write `/root/projects/876-projects/plans/preferences-and-planning-records/reports/final-hosted-fix-report.md` with:
- the outcome;
- files changed;
- the PR URL and merge commit;
- the deploy URL;
- the verification table: command, result, observed / not run;
- anything left open.

---

# Follow-up task (2026-11-10, after the serviceAuthenticator fix)

The user signed in on a phone at `https://876-projects.vercel.app` and saw the banner **"Access could not be verified. App access is temporarily unavailable. Try again shortly."** with an empty page.

## Evidence the orchestrator collected

The `876-projects-api` logs show the web's host calls being rejected:
- `POST /v1/host/account/app-memberships/me/retrieve` returns 401.
- `POST /v1/host/workspace/members/list` returns 401.

The `876-projects` web logs have no errors.

## Likely areas (verify; do not assume)

- How the web authenticates to the Projects API for `/v1/host/*` routes, and which key or token it sends. Web env: `API_876_SECRET_KEY` is the minted live key for app `876-projects`, plus `SESSION_COOKIE_SECRET`, `SESSION_COOKIE_NAME=876-session`, `IDENTITY_PROVIDER=876`, `OAUTH_ISSUER=https://876-api.vercel.app`, `OAUTH_AUDIENCE=876_ece8a20921124f93a75f98a987813504` (the `876-projects` client_id), and `API_URL` pointing at Core.
- The API's `serviceAuthenticator` (scoped `projects`) verifying that key against Core. Does the `876-projects` key have the scopes this route needs? The `876-projects` manifest scopes are in monorepo `apps/api/scripts/credential-manifest.json`.
- Session verification in hosted `identity/session-verifier.ts`: the issuer and audience must match the tokens Core issues. Core's issuer is its request origin (`https://876-api.vercel.app`) unless it is configured.
- Whether the Core app registration or entitlements give the single user access to `876-projects`.

You may read logs (`vercel logs … --scope efesto1`), env names (`vercel env ls --scope efesto1`; never print values), Core's database read-only (`DIRECT_DATABASE_URL` in `/root/projects/876/apps/api/.env`), and the Projects database read-only (`apps/api/.env` in Community).

## What you may change

- Code in the monorepo hosted package or in Community, through PRs that you merge.
- Env vars on `876-projects` or `876-projects-api` only, via `vercel env add`/`rm` with `--scope efesto1`.
- Rebuild and redeploy only those two projects, using the prebuilt commands above. Web: `build web`, then deploy from `.vercel-web` with project id `prj_u06jGBRPyLo7Y4aNV76fMyjjPEdw`. Deploy at most three times in total. Note that env changes only take effect after a redeploy.

Do not write data to Core except to add a missing entitlement or membership row for the existing user. If you need to do that, report exactly what you changed.

## Done when

An authenticated request that matches what the browser does returns 200 for `app-memberships/me/retrieve`, and `https://876-projects.vercel.app` stops showing the banner. If you cannot simulate a signed-in session, say so and report the 401 cause you fixed, with evidence.

Report to `reports/final-projects-access-report.md`, using the same format as before.

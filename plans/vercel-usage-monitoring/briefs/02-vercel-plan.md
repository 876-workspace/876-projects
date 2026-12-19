# Vercel plan reader

## Outcome
The gateway account's detected plan names the Vercel plan (for example `Vercel Pro · AI Gateway token pass`) when a Vercel token is available.

## Target
1. `usage-readers.ts`: `readVercelPlan({ env, fetch, baseUrl? })` → `string | null`. With `VERCEL_TOKEN` set: if `VERCEL_TEAM_ID` is set, `GET https://api.vercel.com/v2/teams/{id}` and read `billing.plan`; otherwise `GET /v2/user` and read `user.billing.plan` (fall back to `user.softBlock`-free `hobby` only if `billing` is absent and the response is 200). Map `hobby`→`Hobby`, `pro`→`Pro`, `enterprise`→`Enterprise`, anything else title-cased. Any failure → null. Validate with Zod (`looseObject`).
2. Collector: for a gateway subject, call it alongside the credits read (same signal and timeout) and build the label `Vercel <Plan> · AI Gateway token pass`, or the Phase 1 label when null.
3. The variable names come from the subject env plus `process.env`; add nothing to source.

## Tests
Team response, user response, 403 → null, missing token → null with no fetch, label composition in the collector test.

## Checks
Scoped vitest for the two test files and cli tsc. Live check only if `VERCEL_TOKEN` is already in your environment; otherwise say it was not run.

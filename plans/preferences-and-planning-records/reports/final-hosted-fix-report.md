# Final hosted fix report

## Outcome
Fixed. `876-projects-api` authenticated routes no longer return 500. `identity876` now implements `serviceAuthenticator`, and a provider audit found and fixed one more gap (`preferencePolicy`). One redeploy was used (limit three).

## Files changed (monorepo, packages/projects-hosted/src)
- providers/identity/876.ts: lazy `serviceAuthenticator` getter (scoped `projects` authenticator)
- providers/identity/types.ts: stale local contract gains `serviceAuthenticator`
- providers/identity/876.contract.test.ts: new
- providers/preference-policy/876.ts: new (standard profile, no locks, same behavior as Community local)
- providers/entry.ts: adds `preferencePolicy` to the hosted set
- providers/entry.test.ts: nine providers instead of eight
- providers/entry.contract.test.ts: new; typed against the SDK contracts plus a member-by-member check of all nine providers
- guidance-admin.test.ts: fixture gains fields the current SDK requires

## PR and deploy
- PR: https://github.com/876-workspace/876/pull/948 (merged, `--merge --admin`)
- Merge commit: 49e9814aeef04e808295aeffb5f98f3302a86b5b
- Deploy: https://876-projects-ihiy14307-efesto1.vercel.app (production, aliased to https://876-projects-api.vercel.app); prebuilt, `--archive=tgz`

## Verification
| Command | Result | Status |
| --- | --- | --- |
| `tsc --noEmit -p tsconfig.json` (projects-hosted) | 0 errors | observed |
| `pnpm -s test` (projects-hosted) | 149 files, 1448 tests passed | observed |
| Provider member comparison, SDK `types/providers.ts` vs `entry.ts` | only gap: `preferencePolicy` missing; fixed and asserted | observed |
| `node apps/projects/scripts/vercel.mjs build api` | build completed; bundle contains `get serviceAuthenticator` | observed |
| `vercel deploy --prebuilt --prod --yes --archive=tgz --scope efesto1` | Ready, Production | observed |
| `curl https://876-projects-api.vercel.app/health` | 200 | observed |
| MCP `preferences_resolve {}` via `876-projects-mcp` | full preference list returned, no `projects/internal-error` | observed |
| `vercel logs` | not needed, no failure | not run |

## Open
- `preferencePolicy876` is a placeholder (standard profile, no locks). Env does not set `PREFERENCE_POLICY_PROVIDER=876`, so it is unused today; real Cloud policy is future work.
- The worktree `/root/wt-vercel-876` is still on branch `fix/hosted-service-authenticator` (merged).
- The other seven projects, env, databases and DNS were not touched.

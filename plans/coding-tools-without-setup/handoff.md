# Handoff of the coding tools delivery

You are the orchestrator now. The owner approved everything through merge and deploy on 24 December 2026, and asked that Claude usage stay low: let Grok write the code, keep your reads short.

## Your authority

You are the orchestrator, not a worker. The launch prompt's "Do not commit, push, switch branches" is the standard line for workers and does not apply to you. The owner approved commit, push, pull request, merge and one deploy for this plan on 24 December 2026. The workers you launch still don't commit. Carry on through every resume step below; don't stop after the review.

## Accounts

Don't use claude2 for anything: not for yourself, and not for a worker. The owner said so on 24 December 2026. You run on claude3. Grok writes the code; if a Claude worker is ever needed, use claude3.

## Current state

As of 00:55 UTC on 25 December 2026.

- Phases 1 and 2 are merged (#586), with a follow-up for two Grok launch faults and PROJ-1284 (#591). Main is `fc5852762`; both daemons run it.
- Deployed once from `ace0945f6`: web `0e861d61`, API `37ca8da8`. The catalog sync preview had nothing to write. #591 changes the CLI and one SDK seed row, so it was not deployed.
- The stored Grok reading (71%, resets 31 December 17:34 UTC) matched Grok's `/usage` screen, with one row for both machines.
- On powerhouse, Grok resolved and preflighted with no model and replied with no `--model`. A full `eight76 delegate` without `--model` has not been run since #591.
- The saved Grok `configDir` in `/root/.876/accounts.json` on both machines was made absolute by hand before #591. Backup: `accounts.json.bak-grok-tilde`.
- The orchestrator's delegation token expired, so 876 has no final report, finalize or Issue close-out for this delivery.
- The Claude Duet plan (PROJ-1271) holds the other launch defects found here.

## Resume steps

1. Run `eight76 delegate --harness grok --effort high --task "Reply ready"` on both machines.
2. Launch Phase 3 (Brief `impbrf_01a2a929c87f70c9a8fd54033f87790e`) on Grok.
3. Run `eight76 run finalize --run imprun_01a2a929ba7f777a96f6007e61f68515 --pr https://github.com/876-workspace/876-projects/pull/586`, then `plan.reconcile` (`dryRun`), close the Issues and remove both worktrees.

## Release

What worked on 24 December 2026, from a `git archive origin/main` export in `/root/rel-<slug>` on powerhouse:

- `pnpm install --frozen-lockfile --prefer-offline`, then `pnpm --filter @876/projects build`.
- Web: copy `/root/migrate/out/projects.json` from hz-main into a 700 folder, export its values, set `NEXT_SKIP_BUILD_TYPECHECK=1` and `NODE_ENV=production`, run `npx opennextjs-cloudflare build` in a systemd user unit (about 10 minutes), load `/root/.config/876/cloudflare.env`, then `npx wrangler deploy`. Error 10021 is a startup limit: wait 45 seconds and deploy again without a rebuild. Shred the copied file.
- API only if `apps/api` or SDK code it uses changed: build `packages/projects-provider-876` from 876 main, copy `dist` and `package.json` into `apps/api/node_modules/@876/projects-provider-876`, then `pnpm deploy:api`. New catalog seed rows also need the catalog sync.
- Live now: web `0e861d61`, API `37ca8da8`, built from `ace0945f6`.
- The catalog sync needs `PROJECTS_DATABASE_URL="${PROJECTS_DB_URL}&uselibpqcompat=true&schema=projects"` from `/root/.config/876/projects-db.env`.
- Both daemons rebuild themselves from main after a merge; confirm with `eight76 daemon status`.

## Blockers

The expired delegation token. Start the next orchestrator as a new session.

## References

- Verified facts about Grok's answers are in Brief 02 and Decision D02.
- PROJ-1241: the main `claude` account has no usage reading. Not part of this plan.

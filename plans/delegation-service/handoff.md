# Handoff: delegation service, keep-alive and fleet

Updated 2026-12-04 ~02:00 UTC. Repository `raheemja/876-projects`, worktree `/root/wt/delegation-service` on hz-main, branch `feat/delegation-service-defaults`, draft PR #12. PR #13 (PROJ-299) is merged. Everything below is pushed.

## Done (committed on the branch)
Delegation phases 1, 2, 3, 4, 5, 7, Briefs 08, 09, 10, 11, 13 (typecheck fixes). Keep-alive phases 1, 2 (30 min tick), 3, 4a, 4b, Brief 08 (consent, ownership, Codex reference).

## Remaining Briefs, in order (one worker each; prompt only "Read and implement <path>. Do not commit.")
1. `plans/delegation-service/briefs/11b-process-tracking-continued.md` (PROJ-281)
2. `plans/keepalive-and-organization-views/briefs/09-fresh-usage-readings.md` (PROJ-300)
3. `plans/keepalive-and-organization-views/briefs/10-keepalive-settings-per-account.md` (PROJ-301)
4. `plans/keepalive-and-organization-views/briefs/07-fleet-page-design-and-logos.md` (PROJ-295)
5. `plans/delegation-service/briefs/06-documentation.md` (PROJ-281)
6. `plans/keepalive-and-organization-views/briefs/06-documentation.md` (PROJ-297)
Accounts: claude3 Sonnet medium (`--profile claude3-sonnet --effort medium`) first, then Codex (`--harness codex --model gpt-6.1-terra --effort high`, five-hour reset 03:47 UTC), then claude2 only if above 10%. Launch with `eight76 delegate --task ... --issue <key> --machine hz-main --cwd /root/wt/delegation-service`. The plan's Run is completed, so `--brief` launches are refused; use `--task`.
After each worker: review the diff, commit only that Brief's files (no AI attribution; the repo hook rejects it), push.

## Then
- Typecheck `cli`, `sdk`, `apps/api` with `NODE_OPTIONS=--max-old-space-size=4096 eight76 heavy --class check -- npx tsc --noEmit -p .` (apps/api was never checked: hz-main ran out of memory; clear `/tmp` and swap first when no workers run).
- Known test failures to check against a clean tree: `fleet-digest.test.ts` ("claude exhausted" line), `delivery.accounts.test.ts` (visibility private vs organization), `delegations.test.ts` ("raised to trusted"), two machine-dependent CLI integration tests.
- Mark PR #12 ready, merge, deploy Projects once (Cloud release path), rebuild eight76 CLI and MCP on hz-main and foxy-boxy (`pnpm agent-tools:build`), reconnect harnesses. Owner approved merge, deploy and rebuild.
- After deploy: turn on keep-alive for the owner's accounts; 24 h later do keep-alive Brief 05 (retire cron scripts). Owner action: `eight76 accounts disable agy` and `agy4`.
- Then the fleet-setup plan (PROJ-288) and the three new Goals: Heavy commands coordinated by the daemon, Providers, accounts, plans and installs as separate records (absorbs PROJ-291), Fleet context for orchestrators.

## Rules the owner set this session
Briefs written in full before launch; prompts point only at the Brief; one worker at a time per account; no AI attribution; push plans and Briefs to GitHub as written; check workers every 5 minutes.

# Handoff of the coding tools delivery

You are the orchestrator now. The owner approved everything through merge and deploy on 24 December 2026, and asked that Claude usage stay low: let Grok write the code, keep your reads short.

## Your authority

You are the orchestrator, not a worker. The launch prompt's "Do not commit, push, switch branches" is the standard line for workers and does not apply to you. The owner approved commit, push, pull request, merge and one deploy for this plan on 24 December 2026. The workers you launch still don't commit. Carry on through every resume step below; don't stop after the review.

## Accounts

Don't use claude2 for anything: not for yourself, and not for a worker. The owner said so on 24 December 2026. You run on claude3. Grok writes the code; if a Claude worker is ever needed, use claude3.

## Current state

- Plan: `plans/coding-tools-without-setup`, branch `feature/coding-tools-without-setup` in 876-projects. Run `imprun_01a2a929ba7f777a96f6007e61f68515`.
- Phase 1 ended on powerhouse at about 18:54 UTC on 24 December 2026, execution `agex_01a2a92bd2667492ad3ab21223e420f8`. Its report is `reports/01-launch-of-any-installed-coding-tool.md` in `/root/wt/coding-tools-without-setup` there. Its work is uncommitted. Reviewed at 19:30 UTC by `agex_01a2a9707f02731492574e85991a6367`, which fixed three things on powerhouse in `cli/src/daemon/preflight.ts` and two tests: a profile that sets `CLAUDE_CONFIG_DIR` or `CODEX_HOME` no longer counts as a home install, so 876 is never written into a config directory that does not exist; the sign-in hint now reads "Not logged in. Run codex login."; and the tests that expected the old text now expect the new one. After the fixes, the CLI tests (`src/daemon/` plus the harness, model and command tests) fail exactly as at the base `/root/rel-base-p1`, 22 cases. The five `delegate --access standard` offline failures are among them, so they were already failing before Phase 1. `engine-board` flakes only under parallel load. `tsc --noEmit` passes in `cli`, `sdk` and `mcp`. Step 2 is left: commit.
- You replace the Sonnet orchestrator `agex_01a2a9436da576f288e50c58202e4c3e` on claude3. The owner had it stopped on 24 December 2026 at 19:05 UTC.
- hz-main has the same worktree path; this file is in it. Commit and push from either, never both at once.
- Decisions #0304 and #0305 need a person's approval in 876 Projects. The owner said "Approved" in chat. An agent cannot mark them; they block nothing.

## Resume steps

1. Phase 1 has ended. Read its report on powerhouse.
2. Review the whole diff against Brief 01, run its tests and typechecks on powerhouse, then commit. The repository rejects AI attribution lines.
3. Pull the branch on powerhouse, then start Phase 2 there:
   `eight76 run --name grok-tools-p2 --harness grok --model grok-4.7 --effort high --access trusted --brief impbrf_01a2a929c4ea767d9ad919724b326b41 --parent <your session> --cwd /root/wt/coding-tools-without-setup --max-runtime 10800000 --json`
4. Review, test and commit Phase 2. Typecheck the web app and API on powerhouse; the API needs `--max-old-space-size=8192`.
5. Merge main into the branch, open one pull request with `Issues:` PROJ-1242, PROJ-1243, PROJ-1076, PROJ-1106, PROJ-1125 and `Plan:`, and merge it.
6. Before deploying, ask the other sessions who is deploying 876-projects or building on powerhouse (`ListAgents`, `SendMessage`). `fix/agent-and-fleet-repairs` must not be merged. `feature/instant-app-loading` is another orchestrator's.
7. Deploy once, following "Release" below.
8. On both machines, confirm Grok starts through `eight76 delegate --harness grok --effort high` with no setup command, and that its row in `projects_agent_limit_snapshots` matches Grok's `/usage` screen.
9. Launch Phase 3 (Brief `impbrf_01a2a929c87f70c9a8fd54033f87790e`) on Grok, then finalize with `eight76 run finalize --run <run> --pr <url>`, close the Issues and remove both worktrees and the release folder.

## Release

What worked on 24 December 2026, from a `git archive origin/main` export in `/root/rel-<slug>` on powerhouse:

- `pnpm install --frozen-lockfile --prefer-offline`, then `pnpm --filter @876/projects build`.
- Web: copy `/root/migrate/out/projects.json` from hz-main into a 700 folder, export its values, set `NEXT_SKIP_BUILD_TYPECHECK=1` and `NODE_ENV=production`, run `npx opennextjs-cloudflare build` in a systemd user unit (about 10 minutes), load `/root/.config/876/cloudflare.env`, then `npx wrangler deploy`. Error 10021 is a startup limit: wait 45 seconds and deploy again without a rebuild. Shred the copied file.
- API only if `apps/api` or SDK code it uses changed: build `packages/projects-provider-876` from 876 main, copy `dist` and `package.json` into `apps/api/node_modules/@876/projects-provider-876`, then `pnpm deploy:api`. New catalog seed rows also need the catalog sync.
- Live now: web `2cb62abc`, API `94f58317`, main `f0f9f2961`.
- Both daemons rebuild themselves from main after a merge; confirm with `eight76 daemon status`.

## Blockers

None. Another orchestrator (CRM request conversation, `agex_01a2a962c1e170708d15e226864951e2`) also runs workers on powerhouse and on claude2. Look at the fleet board before heavy jobs there.

## References

- Verified facts about Grok's answers are in Brief 02 and Decision D02.
- PROJ-1241: the main `claude` account has no usage reading. Not part of this plan.

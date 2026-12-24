# Handoff of the coding tools delivery

You are the orchestrator now. The owner approved everything through merge and deploy on 24 December 2026, and asked that Claude usage stay low: let Grok write the code, keep your reads short.

## Current state

- Plan: `plans/coding-tools-without-setup`, branch `feature/coding-tools-without-setup` in 876-projects. Run `imprun_01a2a929ba7f777a96f6007e61f68515`.
- Phase 1 runs on powerhouse as Grok 4.7 high, execution `agex_01a2a92bd2667492ad3ab21223e420f8`, in `/root/wt/coding-tools-without-setup` there. Its work is uncommitted. That checkout is behind the branch by plan commits only.
- hz-main has the same worktree path; this file is in it. Commit and push from either, never both at once.
- Decisions #0304 and #0305 need a person's approval in 876 Projects. The owner said "Approved" in chat. An agent cannot mark them; they block nothing.

## Resume steps

1. Wait for Phase 1 to end: `ssh powerhouse 'pgrep -ax grok'` every few minutes, or a Monitor. Its report goes to `plans/coding-tools-without-setup/reports/`.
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

None.

## References

- Verified facts about Grok's answers are in Brief 02 and Decision D02.
- PROJ-1241: the main `claude` account has no usage reading. Not part of this plan.

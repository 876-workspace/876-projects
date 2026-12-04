# Usage window keep-alive, account details and organization views

Issues: PROJ-297 (keep-alive), PROJ-295 (account names and plan details), PROJ-296 (organization board and live view, personal queue).
Goal: Fleet machines, accounts and quotas.
Repository: raheemja/876-projects, worktree /root/wt/delegation-service, branch feat/delegation-service-defaults.
Follows plans/delegation-service (Phase 3 there groups accounts by account reference; this plan builds on it).

## Outcome

- Each subscription keeps a 5-hour usage window running all the time, if its owner turns the keep-alive on. It's off by default for every organization.
- Fleet lists each account by masked account name and plan, not by config folder names like "agy2".
- The board and the live view show everyone in the organization. The queue and the Fleet page show only the viewer's own launches, machines and subscriptions.
- The board JSON says who owns each item, which Issues are claimed, and when it was built.

## Facts this plan rests on (checked 2026-12-03)

- Three cron scripts on hz-main run every 5 minutes: `/usr/local/bin/claude-window-keepalive`, `codex-window-keepalive` and `agy-window-keepalive`. They use `window-active` (a Python script that reads `/root/.876/daemon/usage.json`) to decide without a model call.
- The Claude script pings only the `claude` account. claude2 was paused on 2026-11-24, and claude3 was never added.
- The agy script has pinged nothing since `gemini-3.8-flash-low` was withdrawn. `agy models` now offers `gemini-4-hydrogen-low` and no Claude models.
- Google folded the separate Argon bucket into the general Gemini quota.
- The agy and agy4 subscriptions have lapsed. agy2 and agy3 are the only active Gemini accounts.
- `cli/src/daemon/buckets.json` already lists buckets per harness, with a `probeModel`. It still has the `argon` bucket and the withdrawn Gemini model.
- The usage reader (`cli/src/daemon/usage-preflight.ts`) already takes a server lease per account reference, so one machine reads a shared subscription.
- Board visibility is `canSee(viewer, {ownerUserId, visibility})` in `apps/api/src/modules/delivery/delivery.fleet-access.ts`. Private machines of other members are hidden.

## Phases

### Phase 1
Quota buckets and ping models. Brief 01. Covers PROJ-297. Runs after delegation-service Phase 3 is in the branch.

### Phase 2
Keep-alive in the daemon. Brief 02. Covers PROJ-297. Runs after Phase 1.

### Phase 3
Account names and plan details. Brief 03. Covers PROJ-295. Runs beside Phases 1 and 2.

### Phase 4
Organization board and live view, personal queue. Brief 04. Covers PROJ-296. Runs beside the others.

### Phase 5
Retire the keep-alive cron scripts. Brief 05. Orchestrator task after Phase 2 runs on both machines for 24 hours.

### Phase 7
Fleet page design and logos. Brief 07. Covers PROJ-295. Runs after Phase 3; UI work.

### Phase 6
Documentation. Brief 06. Published with `docs.write`.

## Decisions

All accepted by the owner on 2026-12-03.

- D01 Keep-alive runs in the daemon, off by default, turned on per person
- D02 Decide from the usage ledger, ping once per bucket
- D03 Buckets and ping models come from the bucket catalog
- D04 One machine pings a shared subscription
- D05 Account names are masked and opt-in
- D06 Board and live view are organization-wide; queue and Fleet are personal
- D07 Board JSON is for agents

## Worker routing

Codex `gpt-6.2-sol` medium first. When Codex is out, claude3 Sonnet medium. When both are out, the orchestrator's own Agent sub-agents (Sonnet, medium). Documentation goes to Gemini Hydrogen on agy2 or agy3. Launch only through `eight76 delegate --brief`.

## Verification

- `pnpm --filter @876/projects-cli test`, `pnpm --filter @876/projects-sdk test`, and the API delivery tests touched.
- `pnpm typecheck` at the root.
- On hz-main, with the preference on: after a window ends, the daemon log shows one ping per active bucket, and the next usage reading shows a running window.
- With the preference off, no ping in 24 hours.
- `eight76 fleet board --json` shows `ownerUserId`, claims and `generatedAt`.
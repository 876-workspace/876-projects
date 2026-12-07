# Fleet account plans, machines and installed tools

Project: PROJ
Issue: PROJ-699
Goal: Providers, accounts, plans and installs as separate records
Issues delivered: PROJ-722, PROJ-699, PROJ-701, PROJ-702, PROJ-703, PROJ-704, PROJ-706

Owner, 2026-12-07 (approved, merge and deploy pre-approved): the fleet should show each account's real plan from the catalogue, the machines it is signed in on, every installed coding tool, and count each account once however many machines hold it. Remote launches must never be lost or start after cancel.

## Summary (checked 2026-12-07 on `fix/ai-catalogue-current-data`)

- Accounts are already keyed by a salted hash of the provider account id (`cli/src/daemon/accounts.ts:515` `resolveAccountRef`), so the 8 accounts are not duplicated. PROJ-703 needs only the duplicate-label flag.
- `readAccountProfile` (`cli/src/daemon/account-profile.ts`) reads `oauthAccount.subscriptionType`, which Claude does not write; the plan is in `oauthAccount.organizationType` (`claude_pro`) and `organizationRateLimitTier`. Codex writes `rate_limits.plan_type` in its session files, which `usage-readers.ts:71` already parses but drops. Antigravity's quota reader already yields `free`/`pro`.
- `Account.planId` and `planLabel` exist (`delivery.prisma:889`) but `planId` is never resolved against the catalogue `AiPlan`.
- Fleet `machines` falls back to every machine that observed a quota window (`delivery.quota-windows.ts:314`), so every account lists both machines; foxy-boxy's registry lacks claude3 although it is signed in there.
- Machine facts carry only T3's version (`cli/src/daemon/machine-monitor.ts:185`); no other tool inventory.
- `eight76 cancel` from another machine cannot end a remote pending launch (`cli/src/daemon/commands.ts:1203`); `daemon start` prints failure when the daemon did start (`commands.ts:217`).

## Decisions

- D01 Plans come only from non-secret metadata, never token files
- D02 An account's machines are the machines with an install for it

## Phases

| Phase | Name | Issue | Brief |
| --- | --- | --- | --- |
| Phase 1 | Plan detection in the daemon | PROJ-701 | `briefs/01-plan-detection-in-the-daemon.md` |
| Phase 2 | Catalogue plan on the account | PROJ-699 | `briefs/02-catalogue-plan-on-the-account.md` |
| Phase 3 | Account machines and registry | PROJ-702 | `briefs/03-account-machines-and-registry.md` |
| Phase 4 | Installed tools per machine | PROJ-704 | `briefs/04-installed-tools-per-machine.md` |
| Phase 5 | Remote cancel and held launches | PROJ-706 | `briefs/05-remote-cancel-and-held-launches.md` |
| Phase 6 | Fleet account and machine views | PROJ-699 | `briefs/06-fleet-account-and-machine-views.md` |
| Phase 7 | Fleet plans documentation page | PROJ-699 | `briefs/07-fleet-plans-documentation.md` |
| Phase 8 | Failing delivery tests | PROJ-722 | `briefs/08-failing-delivery-tests.md` |
| Phase 9 | Daemon and accounts test failures | PROJ-702 | `briefs/09-fix-daemon-and-accounts-tests.md` |

Workers: Gemini Neon high, one phase each, in the main checkout. Phases 1, 4 and 5 touch disjoint files and may run together; 2 follows 1; 3 follows 2; 6 follows 2 to 4; 7 last.

## Verification

Scoped vitest per phase; `pnpm typecheck` once at the end; after deploy, `eight76 fleet status` shows Pro on all three Claude accounts, Plus on Codex, correct machines, and the tool lists.
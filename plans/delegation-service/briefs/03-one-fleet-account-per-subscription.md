# One fleet account per subscription

Issue: PROJ-284
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Decision: D06 in `plans/delegation-service/decisions/`.
Another worker edits `cli/src/cli.ts`, `cli/src/harnesses/`, `cli/src/daemon/profiles.ts`,
`cli/src/daemon/delegations.ts`, `cli/src/daemon/delegate-admission.ts` and
`sdk/src/ai-catalog/seed/harnesses/` at the same time. Do not edit those files.

Read `AGENTS.md` first. Never read token files (`oauth_creds.json`, `antigravity-oauth-token`,
`.credentials.json`, `auth.json` token fields); `cli/src/daemon/accounts.ts` line 273 states the rule.

## Objective

Fleet output lists each subscription once, merged across machines and installs, and leaves out
subscriptions the owner has disabled.

## Evidence (2026-12-03)

`eight76 accounts list` on both machines:

| Account | hz-main ref | foxy-boxy ref | Confidence |
| --- | --- | --- | --- |
| claude | a77db3e0278e | a77db3e0278e | high |
| claude2 | 420a87720a3f | 420a87720a3f | high |
| codex | 4b5491a7a422 | 4b5491a7a422 | high |
| agy | ee28f9897fdf | 2f0122cac7af | low |
| agy2 | f31a55dd7918 | d7015768f3a0 | low |
| agy3 | e6b7d42e8dd7 | 3f1bac67124f | low |
| agy4 | fdf7ef8dffd1 | 810ee0228f5d | low |

Claude and Codex get an identity reference from their sign-in files. agy has no identity source in
`resolveProfileAccount` (`cli/src/daemon/accounts.ts`, about lines 330 to 380 look for
`google_accounts.json`, which current agy installs do not have), so each machine computes an install
reference (`computeInstallAccountRef` in `sdk/src/agent-daemon/account-ref.ts`). Fleet groups by reference
(`buildGroupedAccounts` in `apps/api/src/modules/delivery/delivery.quota-windows.ts`, line 208), so each agy
account appears once per machine. agy and agy4 lapsed on 2026-12-03 and still count as available.

## Requirements

1. **agy identity.** Find a non-secret source of the signed-in Google account for current agy installs:
   a CLI command that prints it (check `agy --help` for status or account commands; run only read-only
   commands) or a non-token state file under `~/.gemini/antigravity-cli/` or `~/.gemini/antigravity/`.
   If one exists, add it to `resolveProfileAccount` so agy gets an identity reference like Claude. If none
   exists, say so in the report and make requirement 2 the path.
2. **Owner links.** Confirm that the existing link path (`computeLinkedAccountRef`, `linkId` in the local
   account entry, `eight76 accounts map` or similar in `cli/src/daemon/accounts-command.ts`) lets the
   owner join the same subscription's installs across machines. If it needs a command, add
   `eight76 accounts link <accountKey> --link <linkId>` with help text, and print the link ID to reuse on
   the other machine.
3. **Disable and enable.** Add `eight76 accounts disable <accountKey>` and `enable <accountKey>`, setting
   the existing `disabled` / `active` status locally and on the server (the same path `accounts add
   --status` uses). No new status value.
4. **Fleet output.** In `buildGroupedAccounts`, leave out accounts whose status is `disabled` unless the
   caller asks for them (add `includeDisabled`, default false, through to the fleet API's query). Readings
   whose reference has no account row and no reading newer than 24 hours are dropped from the fleet list.
   `quotaCheckIn` (`sdk/src/machines.ts`, line 597) prints one line per account reference; when two entries
   share a label and provider, the line says `(<n> installs not linked)` so the duplicate is explained.
5. **Session start summary.** The hook text that lists accounts (search `cli/src/integration/` for
   `quotaCheckIn` or `Accounts:`) uses the same output, so disabled accounts drop out of it too.

## Out of scope

Fleet page layout (a redesign follows in another session) and automatic lapse detection (PROJ-288).

## Verification

- Unit tests: the agy identity source (or its absence), linked refs merging two installs, disable and enable,
  `buildGroupedAccounts` leaving out disabled and orphan readings, `quotaCheckIn` text for unlinked twins.
- Run `pnpm --dir apps/api exec vitest run src/modules/delivery/delivery.usage.test.ts --config vitest.config.ts`
  and any other test file you touch, `pnpm --dir cli exec vitest run src/daemon/accounts.test.ts src/daemon/accounts-command.test.ts`,
  `pnpm --dir sdk exec vitest run src/machines.test.ts` if it exists, and typecheck `cli`, `sdk` and `apps/api`.
- Do not change accounts on the server or run `accounts disable` for real; the owner decides which to
  disable. Report the commands and results.

## Deliverables

Code, tests and the Execution Report, including which agy identity source you found or why there is none.

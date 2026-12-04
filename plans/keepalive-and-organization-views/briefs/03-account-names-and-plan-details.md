# Account names and plan details

Issue: PROJ-295. Decisions: D05.
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Read `AGENTS.md`, `cli/README.md` and the plan `plans/keepalive-and-organization-views/plan.md` first.
Never open or read token files: `oauth_creds.json`, `antigravity-oauth-token`, `.credentials.json`, or token fields in `auth.json`.
Write your report to `plans/keepalive-and-organization-views/reports/` and finish with the execution report.
Another worker may edit `cli/src/daemon/keepalive.ts` and `buckets.*`. Don't edit those.

## Objective
Fleet shows each account as a masked name and plan label when its owner opts in, and as harness and plan otherwise. Never config folder names alone.

## Current code
- `cli/src/daemon/accounts.ts`: accounts with name (config folder alias), harness, config dir and account ref.
- Account ref helpers: `computeAccountRef`, `computeLinkedAccountRef`, `computeInstallAccountRef`.
- Server: the `Account` Prisma model; Fleet accounts in `apps/api/src/modules/delivery/delivery.quota-windows.ts` (`buildFleetAccounts`).
- Web Fleet page: search `web` for the accounts table (`grep -rn "buildFleetAccounts\|fleet.*accounts" web/src | head`).

## Target shape
1. `readAccountProfile(harness, configDir): {email?: string, planLabel?: string}` in `cli/src/daemon/account-profile.ts`. Read only non-secret fields:
   - claude: `<config>/.claude.json` `oauthAccount.emailAddress` and the subscription type field next to it.
   - codex: the `id_token` claims are a token, so don't decode it. Use the email and plan fields the usage response already returns (check `usage-preflight.ts` readers); if none, leave empty.
   - agy: `agy` account metadata outside the token file, if any; otherwise the usage reader's account fields.
   If a field isn't available without opening a token, leave it empty. List what you found per harness in the report.
2. `maskEmail(email)`: first two characters of the local part, `…`, `@`, domain. Pure, tested.
3. User preference `fleet.showAccountNames` (default false). When true, the daemon sends `displayName` (masked) and `planLabel`; when false it sends `planLabel` only. The full email is never sent or logged.
4. Prisma: `displayName String?` and `planLabel String?` on `Account`, with a migration. API and SDK schemas carry them.
5. Fleet page and `eight76 fleet status`: show `displayName · planLabel` or `<Harness> · planLabel`, with the alias in small text.

## Tests
`maskEmail`; profile readers with fixture folders; the API returns the fields; the flag off sends no name.

## Out of scope
Linking accounts across machines (delegation-service Phase 3).

# PROJ-188 Audit C — Pre-Publication Leak & History Audit (`/root/projects/876-projects`)

- **Issue:** PROJ-188 — Audit what blocks one open-source Projects repo
- **Brief:** `impbrf_01a222c8b436712997d2037889037f16` (read-only leak audit)
- **Repository audited:** `/root/projects/876-projects` at `main` (`4baef241`, 6,636 tracked files; 2,442 commits on `HEAD`, 2,665 commits across `--all` / 170 refs)
- **Date:** 2026-11-28
- **Redaction policy:** No secret values, credentials, full personal email local parts, or live opaque token/ID payloads are printed in this report; only `file:line` or `commit:path`, kind, and redacted descriptors.

---

## 1. Executive Verdict

**Recommendation: DO NOT publish git history as-is. Publish via a clean-history restart (single orphan initial commit from a scrubbed working tree).**

### Why a clean-history restart is required
1. **No live API keys, private keys, or credentialed production DB URLs were found** in tracked files or git history — all matched `sk-*`, `ghp_*`, `AKIA*`, `eyJ*`, `-----BEGIN ... PRIVATE KEY-----`, and `876_sk_*` strings in tracked code and history were verified as synthetic test fixtures or doc placeholders.
2. **However, git history is heavily contaminated with non-public operational, identity, and infrastructure metadata** that cannot be safely published as-is:
   - **Personal email exposure in Git metadata:** `r***@gmail.com` appears as commit author in **524 commits on `main`** (592 across `--all`) and as committer in **279 commits on `main`** (299 across `--all`).
   - **Deleted internal plans and docs persist in history:** **1,154 unique paths under `plans/`** (874 deleted from `HEAD`) and **120 unique paths under `docs/`** (all deleted from `HEAD` in `fd387c17`) remain readable in `git log -p --all`.
   - **Live cloud/Vercel/OAuth/DB identifiers in history:**
     - Live Vercel team scope (`efesto1`), `VERCEL_ORG_ID` (`team_<24ch>`), and `VERCEL_PROJECT_ID` (`prj_<28ch>`) in `4ca4421f04:apps/projects-api/package.json` and 6 historical plan/report files (`d768a8d77e`, `354516e25d`, `9f78218553`, `030d16c82b`).
     - Live production OAuth `client_id` / `OAUTH_AUDIENCE` (`876_ec<30ch>`) in `d768a8d77e:plans/preferences-and-planning-records/briefs/final-hosted-fix-handoff.md:112`.
     - Live Supabase pooler host (`aws-1-us-west-2.pooler.supabase.com`) and an incident log of an accidental `prisma migrate deploy` against production in `f8d5f917:plans/preferences-and-planning-records/reports/04a-decision-schema-report.md:23`, plus Neon/Supabase DB split and backup path (`/root/backups/projects-supabase-2026-11-10.dump`) in `d768a8d77e`.
     - Full internal 876 production service topology (`876-api`, `876-billing`, `876-storage`, `876-app`, `876-console`, `876-invoice`, `876-projects`, `876-projects-api`, `876-docs` on `.vercel.app`; `api-dev`/`enterprise-dev`/`mail`/`projects`/`projects-api` on `.87six.dev`; `com.efesto.projects://oauth/callback`).
   - **Internal fleet hostnames, filesystem paths, and live entity IDs throughout history:** 298 occurrences of `hostbox`/`hz-main`/`foxy-boxy`/`hetzner` across 67 paths, 1,997 occurrences of `/root/...` paths across 418 paths, and 225 occurrences of live production `org_`/`prj_`/`iss_`/`imprun_`/`impbrf_`/`agex_` IDs across 81 paths.
   - **Multi-root extracted monorepo graph:** 4 root commits (`ad1b5ec1`, `8ace905a`, `16006199`, `a5d4f088`), 102 remote branches, 66 local branches, 1 backup tag (`backup/live-view-v2-combined`), and 3 local stashes. Rewriting 2,665 commits with `git filter-repo` would be fragile and high-risk compared to an orphan initial commit from a clean export.

---

## 2. Scan Methodology & Coverage

| Check | Scope | Tool / Command | Result |
| ----- | ----- | -------------- | ------ |
| External secret scanners | Host PATH | `which gitleaks trufflehog` | **Not installed** — fell back to custom Python regex + Shannon-entropy scanners over working tree and full `git log -p --all` |
| Tracked working tree scan | 6,636 tracked files (excluding `pnpm-lock.yaml` & binaries) | Python regex + entropy scanner (`git ls-files -z`) | Observed — 113 secret pattern hits (0 live secrets), 84 DB URLs (all loopback/example), 133 emails (0 personal), 129 opaque IDs, 810 host/path hits |
| Targeted domain/infra grep | Tracked working tree | `rg -n -i` (`87six`, `sslip.io`, `nip.io`, `coolify`, `hetzner`, `tailscale`, `ts.net`, `efesto`, `supabase.co`, `neon.tech`, etc.) | Observed — confirmed `projects.87six.dev` in runtime code, `efesto` in `next.config.ts` & auth cookies, 0 `sslip.io` |
| Full git history diff scan | All 2,665 commits across 170 refs (`--all`), excluding `pnpm-lock.yaml` | `git log -p --all --no-color --unified=0` streamed through Python scanner | Observed — 228 `(commit, path, kind, info)` secret/DB hits, 1,997 machine paths, 298 fleet hostnames, 225 opaque IDs, 249 emails, 103 cloud hostnames |
| Historical filename & dump audit | All 2,665 commits (`--all`) | `git log --all --name-status` + `git log --all --name-only` | Observed — 0 `.env.local`/`.pem`/`.key`/`.dump`/`.sqlite` files ever committed; 1,154 `plans/` paths and 120 `docs/` paths in history |
| Git pickaxe sweep | All 2,665 commits (`--all`) | `git log --all -S <term>` for `sslip`, `efesto`, `876_ec`, `supabase.co`, `neon.tech`, `workos`, `projects-supabase` | Observed — `sslip`: 0, `neon.tech`: 0, `876_ec`: 2, `supabase.co`: 3, `efesto`: 34, `workos`: 22, `projects-supabase`: 2 |
| Commit author/committer metadata | `HEAD` (2,442 commits) & `--all` (2,665 commits) | `git log --format="%ae\t%ce"` | Observed — `r***@gmail.com` in 524 `HEAD` / 592 `--all` authored commits |
| Untracked / ignored disk check | Local workspace on disk | `find` + existence check on `.env*`, `.vercel` (no values read) | Observed — 8 untracked local secret/config files on disk (gitignored, not in history) |

---

## 3. Working-Tree Findings (Tracked Files on `main`)

### 3.1 Credentials, API Keys, Tokens, and DB URLs

| Severity | Kind | Location (`file:line`) | Assessment |
| -------- | ---- | ---------------------- | ---------- |
| **Clean (Verified)** | Live API keys / private keys / JWTs | 113 regex hits across 44 files (e.g., `mcp/src/capture/transcript-redactor.test.ts:14-51`, `sdk/src/agent-activity.test.ts:17-22`, `sdk/src/formal-issue.test.ts:65-68`, `cli/src/daemon/accounts.test.ts:58-244`, `apps/api/src/modules/docs/__tests__/docs.markdoc-validation.test.ts:266,285`, `apps/api/src/modules/software/knowledge.auth.routes.test.ts:935`, `mcp/src/config.test.ts:112,119`, `.agents/rules/testing.md:80,147`) | **All synthetic test fixtures or doc placeholders.** Zero real API keys, tokens, or private keys in tracked files. |
| **Clean (Verified)** | Tracked `.env*` files | `.env.example`, `.env.development`, `apps/api/.env.example`, `apps/api/.env.development`, `mcp/.env.example`, `deploy/876-hosted.env.example` | Contain only localhost dev ports or empty variable templates (no secret values). Note `deploy/876-hosted.env.example` and `mcp/.env.example:3` contain internal service topology / `876-projects-api.vercel.app` (see §3.2 & §5). |
| **Clean (Verified)** | Database URLs (`postgresql://`) | 84 matches across 48 files (`.github/workflows/progressive-docs.yml:24-25`, `.github/workflows/projects-migrations.yml:51-52,70`, `apps/api/vitest.*-db.config.ts`, `apps/api/README.md:204-205`, `apps/api/src/scripts/*.ts`, `scripts/verify-extension-slots.mjs:159`, `plans/**`) | **All loopback/placeholder.** Verified credentials are `postgres` (trust), `postgres:localtest` (Docker test port `55444`), `x:x` (`127.0.0.1:1/none`), `test:test`, or `db.example.test`. Zero remote/production DB URLs in working tree. |

### 3.2 Private Hostnames, Internal Domains, and Cloud Coupling

| Severity | Kind | Location (`file:line`) | Detail |
| -------- | ---- | ---------------------- | ------ |
| **High** | Hardcoded production API/web origins in runtime code | `cli/src/integration/connect.ts:34` | `DEFAULT_CONNECT_ORIGIN = 'https://projects.87six.dev'` |
| **High** | Hardcoded production API/web origins in runtime code | `cli/src/integration/credentials.ts:22-23` | `DEFAULT_API_URL` and `DEFAULT_PROJECTS_API_URL = 'https://876-projects-api.vercel.app'` |
| **High** | Hardcoded production API origin in runtime code | `mcp/src/config.ts:18` (also `mcp/.env.example:3`, `mcp/README.md:70`, `mcp/src/config.test.ts:32`) | `DEFAULT_PROJECTS_API_URL = 'https://876-projects-api.vercel.app'` |
| **High** | Hardcoded production web origin in runtime code | `apps/api/src/modules/agent-sessions/agent-session.service.ts:694`; `sdk/src/plans.ts:427`; `src/app/(app)/issues/[issueRef]/_components/issue-detail-data.tsx:170` | Fallback origin `'https://876-projects.vercel.app'` |
| **Medium** | Hardcoded production/internal domain in runtime code | `cli/src/release.ts:233`; `cli/src/end-reason.ts:146`; `src/components/ui/auth/components.tsx:59-60,145` | `https://projects.876.dev`, `projects.87six.dev`, `876.dev`, `efesto` |
| **High** | Hardcoded Sentry org & project | `next.config.ts:138-140` | `withSentryConfig(..., { org: 'efesto', project: '876-projects' })` |
| **Medium** | Internal brand cookie/challenge prefixes | `sdk/src/shared/core/auth/return-to.ts:3`; `sdk/src/shared/core/auth/email-verification-challenge.ts:9,11` | `efesto_auth_return_to`, `efesto:auth:email-verification-challenge` |
| **High** | Fleet hostnames (`hz-main`, `foxy-boxy`, `hostbox`) in scripts, fixtures & tests | `scripts/fleet-reap/README.md:3`; `scripts/fleet-reap/fleet-reap.test.sh:347`; `src/features/fleet/fleet-fixtures.ts:59`; `apps/api/src/modules/delivery/__tests__/delivery.machine-repository.test.ts:36`; `delivery.machine.test.ts:68,75,358,365,570`; `cli/src/daemon/fleet-command.test.ts:97-124`; `cli/src/daemon/preflight.test.ts:284`; `cli/src/daemon/usage-preflight.test.ts:127,272`; `cli/src/guard/busy.test.ts:28,44`; `cli/src/guard/guard.test.ts:323-510+`; `mcp/src/fleet.test.ts:51-562`; `sdk/src/machines.test.ts:127-250`; `src/features/agents/agents-page.fleet.test.tsx:70,86,103`; `src/features/agents/fleet/group-by-machine.test.ts:30,41`; `src/features/agents/fleet/session-fleet-line.test.tsx:101,125,130` | Real private fleet hostnames used directly in operational scripts, UI fixtures (`hz-main`, `claude2`), and unit tests (plus 120+ occurrences in `plans/**`). |
| **Medium** | Host machine paths (`/root/...`) in code & test fixtures | `cli/src/daemon/accounts.ts:528` (`/root/agy2-home`); `cli/src/end-reason.ts:142` (`/root/projects/876-projects/...`, `/root/bin/eight76`); `cli/src/daemon/usage-preflight-command.test.ts:176-177`; `cli/src/end-reason.test.ts:445-456`; `mcp/src/test-support/no-leaked-daemon.test.ts:17,34,49`; `sdk/src/agent-daemon/clean-env.test.ts:19,29,65`; `scripts/fleet-reap/*` | Internal operator machine directory conventions (`/root/projects`, `/root/agy2-home`, `/root/wt`, `/var/log/fleet-reap.log`). Plus 300+ matches inside `plans/**`. |
| **High** | Private monorepo URL & real session capture in SDK fixtures | `sdk/src/runtime/__fixtures__/cline/native-store.json:15-16,28,65,168,422-423,447,484`; `sdk/src/runtime/__fixtures__/opencode/native-store.json:9,55,91,96-97,137,198,405-655` | Captures from real internal agent runs exposing `https://github.com/876-workspace/876.git`, `/root/projects/876`, `/root/.cline/...`, unredacted internal brief text, and live production entity IDs (see §3.3). |
| **Clean (Verified)** | `sslip.io` / `nip.io` / `xip.io` / private server IPs | Entire tracked tree | **0 matches** for `sslip.io`/`nip.io`/`xip.io`. All non-test IPv4 addresses are SSRF blocklist constants (`apps/api/src/platform/ssrf.ts:14-16`) or SVG decimals. |

### 3.3 Live Production Org, Project, Issue, Run, Brief, and Execution IDs

| Severity | Kind | Location (`file:line`) | Detail |
| -------- | ---- | ---------------------- | ------ |
| **High** | Live production Organization ID | `.876/project.json:2` | Hardcoded production `org_<32ch>` and internal project key `PROJ`. |
| **High** | Live production Project ID in SQL migration | `apps/api/prisma/migrations/20261013060000_project_identity/migration.sql:9` | Hardcoded production `prj_<32ch>` in `UPDATE projects_projects ... WHERE id = 'prj_<redacted>'` ("Explicit owner-approved initial identity"). |
| **High** | Live production Project, Issue & Session IDs in SDK fixture | `sdk/src/runtime/__fixtures__/opencode/native-store.json:91,97` | Real `prj_<32ch>`, `iss_<32ch>`, `hses_<32ch>`, and native session UUIDs from a real internal delegation run. |
| **High** | 100+ live production entity IDs in `plans/` | `plans/goal-deletion/manifest.json:6-7,16`; `plans/harness-model-discovery/manifest.json:6-7,16`; `plans/projects-database-foundations/manifest.json:6-7,22-57`; `plans/software-understanding/manifest.json:6-7,22-62+`; `plans/software-understanding/handoff.md:14,41`; `plans/software-understanding/runbook.md:84,93`; `plans/software-understanding/reports/11-people-and-projects-report.md:190`; `fix-01-03-report.md:20`; `fix-suites-report.md:44`; `review-01-03-report.md:90`; `review-phase3-fixes.md:117`; `plans/mcp-tool-surface/reports/06-verification.md:89,134`; `plans/mcp-tool-surface/runbook.md:120` (36+ files total) | Live production `org_`, `prj_`, `iss_`, `imprun_`, `impbrf_`, and `agex_` IDs throughout tracked plans and reports. |

### 3.4 Personal Emails (Working Tree)

- **Clean (Verified):** Zero real personal email addresses found in tracked working-tree files. All 133 matches across 54 files are synthetic test addresses (`*@example.test`, `*@876.test`, `*@876.dev`, `*@x.io`, `*@island.test`, `*@company.jm`, `jane@mailinator.com` in `.agents/rules/testing.md:79`, `git@github.com`, or UI placeholder `name@company.com` in `src/app/(app)/settings/users/_components/users-invitations-section.tsx:310`).

---

## 4. Full Git-History Findings (`git log -p --all`, 2,665 Commits)

### 4.1 Personal Emails in Git Commit Metadata (Blocker for Publishing History)

| Scope | Author Email (Masked) | Commits | Committer Email (Masked) | Commits |
| ----- | --------------------- | ------- | ------------------------ | ------- |
| `HEAD` (`main`, 2,442 commits) | `r***@gmail.com` (**personal Gmail**) | **524** | `r***@gmail.com` (**personal Gmail**) | **279** |
| `HEAD` (`main`, 2,442 commits) | `3***@users.noreply.github.com` / `1***@users.noreply.github.com` | 1,840 / 78 | `3***@users.noreply.github.com` / `n***@github.com` | 1,841 / 322 |
| `--all` (2,665 commits) | `r***@gmail.com` (**personal Gmail**) | **592** | `r***@gmail.com` (**personal Gmail**) | **299** |
| `--all` (2,665 commits) | `l***@local` | 3 | `l***@local` | 3 |

### 4.2 High-Impact Historical Leaks (Even Where Deleted from `HEAD`)

| Severity | Kind | Commit & Path (`commit:path`) | What Is Exposed |
| -------- | ---- | ----------------------------- | --------------- |
| **High** | Production Vercel Team & Project IDs | `4ca4421f04:apps/projects-api/package.json:12` | `VERCEL_ORG_ID=team_<24ch>` and `VERCEL_PROJECT_ID=prj_<28ch>` in `deploy:prod` script |
| **High** | Production Vercel scope, IDs, OAuth client ID, full service map & DB backup path | `d768a8d77e:plans/preferences-and-planning-records/briefs/final-hosted-fix-handoff.md:8-112` (deleted in `2a364af1`) | Vercel team `efesto1`, `VERCEL_ORG_ID=team_<24ch>`, `VERCEL_PROJECT_ID=prj_<28ch>`, live OAuth `OAUTH_AUDIENCE=876_ec<30ch>`, full list of 8 production Vercel apps (`876-api`, `876-billing`, `876-storage`, `876-app`, `876-console`, `876-invoice`, `876-projects`, `876-projects-api`), Neon vs Supabase DB mapping, `/root/backups/projects-supabase-2026-11-10.dump`, harness accounts (`claude2`, `agy2`, `agy3`), `/root/.config/876/credentials.json` |
| **High** | Production Vercel Team & Project IDs in additional plan files | `354516e25d:plans/preferences-and-planning-records/briefs/final-projects-cloud-vercel.md`; `d768a8d77e:plans/preferences-and-planning-records/reports/final-projects-cloud-vercel-report.md`; `9f78218553:plans/preferences-and-planning-records/reports/final-login-loop-report.md`; `030d16c82b:plans/releases-and-shared-rules/reports/01-verification-trial.md`; `030d16c82b:plans/releases-and-shared-rules/reports/13-rule-drift-report.md` | Live Vercel `team_<24ch>` and `prj_<28ch>` IDs |
| **High** | Live production Supabase pooler host & incident disclosure | `f8d5f917:plans/preferences-and-planning-records/reports/04a-decision-schema-report.md:23` (deleted in `2a364af1`) | Discloses production Supabase pooler host (`aws-1-us-west-2.pooler.supabase.com`, db `postgres`) and details an accidental `prisma migrate deploy` against production |
| **High** | Internal mobile/dev domains, Hetzner host specs & bundle ID | `160061993b:START_MOBILE_EXPO.txt` (root commit) | Exposes `api-dev.87six.dev`, `enterprise-dev.87six.dev`, `com.efesto.projects://oauth/callback`, Hetzner host memory specs (`7.7 GB`), and `dev and prod share one database` warning |
| **Medium** | Internal domains & incident postmortems | `218a22d2f7` & `941f0775fd:projects-tracking-reliability-review-2026-10-16.md:116-124`; `acbc61206a:plans/ecosystem-docs-engine/staging/COMM/internals/communications-delivery-platform.md`; `acbc61206a:plans/ecosystem-docs-engine/staging/PROJ/internals/agent-connect-oauth.md`; `c08ee5e726:docs/deployment/netlify.md`; `f01b5af050:docs/projects/fleet/daemon-install.md`; `8be9fe7762:docs/delivery/projects-mobile-ios-design/projects-issues.md` | Exposes `projects.87six.dev`, `projects-api.87six.dev`, `mail.87six.dev`, `enterprise-dev.87six.dev`, `876-docs.vercel.app`, and internal architecture/incident details |
| **High** | Deleted internal `plans/` & `docs/` corpus | 1,154 unique `plans/` paths + 120 unique `docs/` paths across git history (`2a364af1`, `5a44516c`, `fd387c17`, etc.) | Entire internal planning history, architecture inventories (`3bd475d38f:docs/implementation/standalone-decoupling/inventory.json`), handoffs, runbooks, 225 live entity IDs, 298 fleet hostname hits, and 1,997 `/root/...` path hits |
| **Low** | Legacy `.env*` / secret files check | `git log --all --name-status` | Verified: **zero** `.env.local`, `.env.production`, `.pem`, `.key`, `.dump`, `.vercel/project.json`, or real credential files were ever committed. Only `.env.example` and `.env.development` variants existed in history. |
| **Low** | Historical test fixture email | `49b224dc10:packages/account/src/client.test.ts`; `4d494fe3e2:src/server/providers/account/client.test.ts` | Synthetic `d***@hotmail.com` test fixture (deleted from HEAD) |

---

## 5. Untracked / Local-Disk Files Warning (Not in Git, Present on Host)

The following files exist in `/root/projects/876-projects` on disk right now. They are gitignored and **do not appear in git history**, so `git archive` / clean git export excludes them, **but any filesystem copy or tarball of the workspace would leak live credentials**:

- `.env.local` (2 lines)
- `.env.development.local` (9 lines)
- `apps/api/.env.development.local` (14 lines)
- `apps/api/.env.supabase-stale-2026-11` (2 lines)
- `mcp/.env` (2 lines)
- `mcp/.env.bak-netlify` (3 lines)
- `mcp/.env.vercel-backup` (3 lines)
- `.vercel/project.json` (0 lines)
- `plans/one-repo/` (untracked audit drafts) and 2 untracked files under `plans/software-understanding/`
- `.claude/`, `.commandcode/`, untracked legacy `packages/` directory (27 subdirs, 0 tracked files)

---

## 6. Inventory of Tracked Files to Remove, Move Private, or Scrub Before Public Release

### 6.1 Remove from Public Repo (or Move to Private Ops/Hosted Repo)

| Path(s) | Tracked Count | Action | Reason / Evidence |
| ------- | ------------- | ------ | ----------------- |
| `plans/**` (`goal-deletion`, `harness-model-discovery`, `mcp-tool-surface`, `projects-database-foundations`, `software-understanding`) | 280 files | **Remove / archive in 876 Projects or private repo** | Internal plans, runbooks, worker reports, live `org_`/`prj_`/`iss_`/`imprun_`/`impbrf_`/`agex_` IDs, `hz-main`/`foxy-boxy`/`hostbox`, `/root/projects` paths, and monorepo seed drafts (`plans/software-understanding/seed/876/`). |
| `.876/project.json` | 1 file | **Remove** (and remove `!.876/project.json` from `.gitignore:75`) | Contains live production `organization` ID (`org_<32ch>`) and internal project key `PROJ`. |
| `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` | 3 files | **Move private or replace with public contributor-safe versions** | Document internal 876 monorepo ownership, Vercel/Cloudflare reactivation record, internal `.agents/` rules, and `fleet-reap` / private ecosystem workflow. |
| `.agents/**` (`adr/` [16], `rules/` [57], `skills/` [9]) | 82 files | **Move private** (optionally keep curated OSS ADRs only after scrubbing) | Contains internal operational procedures: Vercel Hobby plan deployment workaround (`.agents/skills/deployment/references/procedure.md:48-52`), Sentry `org: efesto` (`.agents/skills/delegation/references/cli.md:89`), internal platform service boundaries, and private monorepo policies. |
| `verification/**` | 17 files | **Remove or move private** | Internal visual/browser verification harnesses; `verification/design-specimen.browser.test.tsx:131` embeds `Efesto Technologies`. |
| `spikes/**` | 20 files | **Remove** | Internal prototype/benchmark spikes (`editorjs`, `tiptap`, `harness`, `hosted-composition`); not imported by production code (`spikes/README.md:4`). |
| `deploy/876-hosted.env.example` | 1 file | **Move to private hosted repo** | Documents private 876-hosted distribution env vars (`WORKOS_COOKIE_PASSWORD`, internal app URLs for Billing/Couriers/CRM/Invoice/Enterprise/Console/Commerce, hosted extension entries). |
| `scripts/fleet-reap/**` | 6 files | **Move to private ops/fleet repo** | Explicitly targets 876 internal fleet hosts (`hz-main`, `foxy-boxy`, `/root/wt`, `/var/log/fleet-reap.log`, `scripts/fleet-reap/README.md:3,39-40`). |
| `scripts/claude/allow-orchestrator-auto-mode.sh`, `scripts/claude/allow-orchestrator-auto-mode.test.py` | 2 files | **Move to private ops repo** | Internal Claude Code orchestrator auto-mode policy naming `876-workspace/876-projects`, `/tmp/orch/mcp-call.mjs`, and Vercel production deploys. |
| `scripts/audit-876-coupling.mjs` | 1 file | **Remove** (after consolidation completes) | Internal decoupling audit script naming `efesto` and all private 876 platform services (`:21,132`). |
| `scripts/check-instructions.mjs`, `scripts/check-instructions.test.mjs` | 2 files | **Remove or adapt** | Coupled to `.agents/` and internal `AGENTS.md` routing table (`package.json:22`). |
| `vercel.ts` | 1 file | **Move private or genericize** | Comment at `vercel.ts:2` names `876-projects-api`; decide whether OSS repo ships a generic Vercel config or keeps hosted deploy config private. |

### 6.2 Scrub In-Place Before the Clean-History Initial Commit

| File(s) | Exact Lines | Required Scrub |
| ------- | ----------- | -------------- |
| `apps/api/prisma/migrations/20261013060000_project_identity/migration.sql` | `:6-9` | Remove the hardcoded production `prj_<32ch>` `UPDATE` statement (or collapse migrations into a clean baseline schema for OSS). |
| `next.config.ts` | `:138-145` | Replace hardcoded Sentry `org: 'efesto'`, `project: '876-projects'` with env vars (`process.env.SENTRY_ORG`, `process.env.SENTRY_PROJECT`) or conditional Sentry wrapping. |
| `cli/src/integration/connect.ts` | `:34` | Remove hardcoded `https://projects.87six.dev` default (require explicit `--origin` / env or localhost default). |
| `cli/src/integration/credentials.ts` | `:22-23` | Remove hardcoded `https://876-projects-api.vercel.app` defaults (use `http://localhost:4030` or explicit env). |
| `mcp/src/config.ts`, `mcp/.env.example`, `mcp/README.md`, `mcp/src/config.test.ts` | `config.ts:18`, `.env.example:3`, `README.md:70`, `config.test.ts:32` | Remove hardcoded `https://876-projects-api.vercel.app` production default. |
| `apps/api/src/modules/agent-sessions/agent-session.service.ts` | `:694` | Replace `'https://876-projects.vercel.app'` fallback with localhost / required `PROJECTS_PUBLIC_URL`. |
| `sdk/src/plans.ts`, `sdk/src/agent-brief.test.ts` | `plans.ts:427`, `agent-brief.test.ts:113,115` | Replace `'https://876-projects.vercel.app'` default origin with `https://projects.example.com` or required param. |
| `src/app/(app)/issues/[issueRef]/_components/issue-detail-data.tsx`, `src/features/projects/components/issue-agent-actions.test.tsx` | `:170`, `:11` | Replace `'https://876-projects.vercel.app'` fallback. |
| `cli/src/release.ts`, `cli/src/release.test.ts` | `:233`, `:429,594` | Replace `'https://projects.876.dev'` fallback. |
| `cli/src/end-reason.ts`, `cli/src/end-reason.test.ts` | `:142,146`, `:445-456` | Scrub `/root/projects/876-projects/...`, `/root/bin/eight76`, and `projects.87six.dev` from comments/regex/tests. |
| `cli/src/daemon/accounts.ts`, `cli/src/daemon/usage-preflight-command.test.ts` | `:528`, `:176-177` | Replace `/root/agy2-home` example path with generic `/home/user/agy2-home`. |
| `sdk/src/runtime/__fixtures__/cline/native-store.json` | `:15-16,28,65,168,422-423,447,484` | Replace captured real session with anonymized fixture (remove `https://github.com/876-workspace/876.git`, `/root/projects/876`, `/root/.cline/...`). |
| `sdk/src/runtime/__fixtures__/opencode/native-store.json` | `:9,55,91,96-97,137,198,405-655` | Replace captured real session with anonymized fixture (remove live `prj_`/`iss_`/`hses_` IDs, `/root/projects/876`, and internal brief text). |
| `src/features/fleet/fleet-fixtures.ts` + 12 test files | `fleet-fixtures.ts:41,59` + tests in §3.2 | Replace `hz-main`, `foxy-boxy`, `claude2` with generic fixture labels (`worker-1`, `worker-2`, `account-2`). |
| `sdk/src/shared/core/auth/return-to.ts`, `email-verification-challenge.ts`, `src/components/ui/auth/components.tsx` | `return-to.ts:3`, `email-verification-challenge.ts:9,11`, `components.tsx:59-60,145` | Review/rename `efesto` cookie/storage/UI strings (`efesto_auth_return_to`, `efesto`, `876.dev`) to generic product-neutral names (coordinate with Audit A/hosted session contract). |
| `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `.gitignore`, `.github/workflows/projects-migrations.yml` | `README.md:13-15,31`, `CONTRIBUTING.md:8,31`, `.gitignore:75,131`, `projects-migrations.yml:21,36,50` | Update `README.md`/`CONTRIBUTING.md` for standalone OSS (remove internal `PROJ` / Supabase / `src/server` / extraction references); remove `.agents/rules/database-schema.md` path trigger and hardcoded old SHA `714672e0...` from `projects-migrations.yml`; remove `!.876/project.json` from `.gitignore`. |
| `mcp/src/__fixtures__/docs/docs-resource-typedoc.json` | `:1` | Regenerate or scrub `projects/876-projects/...` & old commit URL `e9e55d1b...` if publishing clean history. |
| `cli/src/daemon/taps/codex-stream.test.ts` | `:252` | Replace `/Users/<user>/` test path with generic `/workspace/project` if desired. |

---

## 7. Pre-Publication Clean-History Checklist

1. Apply all removals (§6.1) and in-place scrubs (§6.2) on the consolidation branch.
2. Export the scrubbed tree cleanly via `git archive` (never copying `.git`, `.env*`, `.vercel`, `.claude`, `.commandcode`, or untracked `packages/`).
3. Initialize a fresh repository (`git init`) with a single clean initial commit authored under the organization/public identity (not `r***@gmail.com`).
4. Run `gitleaks detect --no-git` and `trufflehog filesystem` (install in CI) plus a grep verification pass confirming zero hits for `hz-main`, `foxy-boxy`, `hostbox`, `87six.dev`, `876-projects.vercel.app`, `876-projects-api.vercel.app`, `efesto`, `sslip.io`, `supabase.co`, `/root/projects`, `org_[0-9a-f]{16}`, `prj_[0-9a-f]{16}`, `team_[A-Za-z0-9]{16}`, and personal email domains.
5. Add automated secret scanning (`gitleaks` or GitHub Secret Scanning + push protection) to `.github/workflows/` before flipping visibility to public.

---

## 8. Uncertainty & Unverified Items

- **External scanner binaries (`gitleaks`, `trufflehog`):** Not installed on this machine; scanning relied on custom Python regex + Shannon-entropy scripts over `git ls-files` and `git log -p --all`. Installing and running `gitleaks` / `trufflehog` on the final scrubbed export before publication is recommended as an independent second pass.
- **Lockfile & binary files:** `pnpm-lock.yaml` (660 KB) was checked separately with `rg` for private registry URLs, auth tokens, `876-workspace`, `efesto`, `vercel`, and `supabase` — **clean** (only standard public npm packages). Binary assets (images/fonts/icons under `public/` and `src/ai/branding/assets/`) were skipped in full-text regex scanning.
- **Pre-existing dirty working-tree edits:** Five tracked files (`cli/src/cli.ts`, `mcp/src/agent-session-tools.ts`, `mcp/src/delegate-tools.ts`, `mcp/src/work-session.ts`, `sdk/src/agent-session-state.ts`) had pre-existing uncommitted modifications outside this brief's scope and were left untouched; the scan audited their current on-disk state and `HEAD`/history.
- **Public vs private status of `876-workspace` / `876.dev` branding:** This audit flags `876.dev`, `87six.dev`, `876-projects.vercel.app`, `876-projects-api.vercel.app`, and `efesto` because they tie the OSS defaults directly to private hosted infrastructure; the consolidation plan should confirm which public brand domain (if any) remains in `SECURITY.md` and docs.

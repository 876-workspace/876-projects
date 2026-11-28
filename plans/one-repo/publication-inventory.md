# PROJ-188 Phase 4 — Pre-Publication Private Archive Inventory

- **Issue:** PROJ-188 — Audit what blocks one open-source Projects repo
- **References:** [Audit C](audit-c.md) (§3, §5, §6, §7) · [Consolidation Plan](plan.md) (Phase 4)
- **Date:** 2026-11-28
- **Purpose:** Authoritative inventory of every tracked file and folder in `876-projects` that must be archived privately or removed before creating the clean-history public export (`git archive` → orphan initial commit), plus the remaining in-place scrubs and export gate checks.

> **Status note:** Nothing listed in §1 has been deleted or moved yet. Archival and removal happen during the final Phase 4 clean-history export after Phase 1–3 cutover readiness and `plan.reconcile` (`dryRun`) verification.

---

## 1. Tracked Files & Folders to Archive Privately or Remove Before Export

Total tracked files in primary private-archive groups: **416 tracked files** (plus 14 build-time hosted-composition files staged for Phase 3/4 retirement).

| Path(s) | Tracked Files | Action | Archive Destination | Reason / Evidence | Downstream Updates Required Before Export |
| --- | ---: | --- | --- | --- | --- |
| `plans/**` (`goal-deletion/` [2], `harness-model-discovery/` [2], `mcp-tool-surface/` [60], `projects-database-foundations/` [27], `software-understanding/` [189]; plus untracked `plans/one-repo/`) | 280 | **Archive & remove** | 876 Projects records + private archive repo | Internal plans, runbooks, worker reports, live production `org_`/`prj_`/`iss_`/`imprun_`/`impbrf_`/`agex_` IDs, private fleet hostnames (`hz-main`, `foxy-boxy`, `hostbox`), `/root/...` paths, and monorepo seed drafts (`plans/software-understanding/seed/876/`). | Run `plan.reconcile` (`dryRun`) and verify zero unimported records before deleting. |
| `.876/project.json` | 1 | **Remove** | Private ops/repo config (or recreate locally per checkout) | Contains live production `organization` ID (`org_<32ch>`) and internal project key `PROJ` (Audit C §3.3). | Remove the `!.876/project.json` un-ignore line from `.gitignore:75`. |
| `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` | 3 | **Archive & replace (or remove)** | Private archive / 876 guidance catalog | Root agent charters document internal 876 monorepo ownership, Vercel/Cloudflare reactivation records, `fleet-reap`, private `.agents/` routing rules, and internal workflow conventions. Replace with a minimal contributor-safe `AGENTS.md` (or omit) in the public export. | Remove or update `check:instructions` in `package.json:22`. |
| `.agents/**` (`adr/` [16], `rules/` [57], `skills/` [9]) | 82 | **Archive & remove** (curated OSS ADRs may be re-published only after scrubbing) | Private archive / 876 guidance catalog | Internal operational procedures, Vercel Hobby plan deployment workaround (`.agents/skills/deployment/references/procedure.md:48-52`), Sentry `org: efesto` (`.agents/skills/delegation/references/cli.md:89`), internal platform service boundaries, and private monorepo policies. | Remove `.agents/rules/database-schema.md` path triggers from `.github/workflows/projects-migrations.yml:18,33`. |
| `scripts/fleet-reap/**` (`README.md`, `fleet-reap`, `fleet-reap.service`, `fleet-reap.test.sh`, `fleet-reap.timer`, `install.sh`) | 6 | **Move private** | Private ops / fleet repo | Operational host-reaper scripts explicitly targeting internal 876 fleet machines (`hz-main`, `foxy-boxy`, `/root/wt`, `/var/log/fleet-reap.log`; `scripts/fleet-reap/README.md:3,39-40`). | None in product packages. |
| `scripts/claude/**` (`allow-orchestrator-auto-mode.sh`, `allow-orchestrator-auto-mode.test.py`) | 2 | **Move private** | Private ops / fleet repo | Internal Claude Code orchestrator auto-mode hook policy naming `876-workspace/876-projects`, `/tmp/orch/mcp-call.mjs`, and Vercel production deploys. | None in product packages. |
| `deploy/876-hosted.env.example` | 1 | **Move private** | Private hosted / ops repo | Documents private 876-hosted distribution env vars (`WORKOS_COOKIE_PASSWORD`, internal app switcher URLs for Billing/Couriers/CRM/Invoice/Enterprise/Console/Commerce, hosted extension entry points). | Keep standalone `.env.example` and `apps/api/.env.example` clean and self-hosted. |
| `verification/**` (browser verification configs, helpers, and `*.browser.test.tsx`) | 17 | **Archive & remove** | Private archive / QA repo | Internal visual/browser verification harnesses; `verification/design-specimen.browser.test.tsx:131` embeds `Efesto Technologies`. | Confirm no CI workflow or `package.json` script invokes `verification/`. |
| `spikes/**` (`editorjs/`, `tiptap/`, `harness/`, `hosted-composition/`, configs, `README.md`) | 20 | **Archive & remove** | Private archive repo | Internal prototype and benchmark spikes (`spikes/hosted-composition/private-{extensions,providers}.*`, editor benchmarks); explicitly not imported by production code (`spikes/README.md:4`). | Remove `test:spikes`, `test:spikes:browser`, and `spikes:bundle` from `package.json:17-19`. |
| `scripts/audit-876-coupling.mjs` | 1 | **Archive & remove** | Private archive repo | Internal decoupling audit script enumerating `efesto` and all private 876 platform services (`:21,132`); obsolete once consolidation completes. | None in `package.json`. |
| `scripts/check-instructions.mjs`, `scripts/check-instructions.test.mjs` | 2 | **Archive & remove** (or rewrite for public docs) | Private archive repo | Hardcoded validator for `.agents/` rules/skills and internal `AGENTS.md` routing table. | Remove `check:instructions` from `package.json:22`. |
| `vercel.ts` | 1 | **Move private or genericize** | Private hosted deployment repo | Comment at `vercel.ts:2` names `876-projects-api` and hardcodes hosted cron schedule routes. Decide before export whether OSS ships a generic Vercel template or keeps hosted Vercel config private (Plan Phase 4). | If moved private, verify no public build script requires root `vercel.ts`. |

### 1.1 Hosted Build-Time Composition Scaffolding (Retire After Phase 2/3 Parity)

These files support build-time hosted substitution during the transition. Keep them through Phase 3 verification; archive or remove any that become obsolete once the private provider package installs as a standard server-side adapter (`PROJECTS_PROVIDERS=876`):

| Path(s) | Tracked Files | Condition for Archival / Removal |
| --- | ---: | --- |
| `scripts/compose-prisma-schema.{mjs,d.mts,test.mjs}` | 3 | Archive/remove after Phase 2 merges extension Prisma models and migrations into `apps/api/prisma/`. Update `.github/workflows/projects-migrations.yml:14,29`. |
| `scripts/hosted-substitution-rule.{mjs,d.mts}` | 2 | Archive/remove after Phase 3 removes build-time app/API/MCP source substitution. |
| `scripts/verify-extension-slots.mjs`, `scripts/verify-hosted-composition.mjs`, `scripts/verify-hosted-provider-composition.mjs` | 3 | Keep only the provider-contract verifier needed for the public provider interface; archive legacy app-extension slot verifiers and remove `verify:extension-slots` from `package.json:26` if retired. |
| `scripts/fixtures/hosted-extension/**` | 8 | Archive/remove alongside build-time app extension substitution once Phase 3 completes. |
| `apps/api/scripts/hosted-providers-{hooks,loader}.mjs`, `mcp/scripts/hosted-mcp-{hooks,loader}.mjs` | 4 | Review at Phase 3 completion; retain only generic runtime provider loading if needed and archive hosted-specific build hooks. |

---

## 2. Git History & Untracked Local Host Files (Never Export Directly)

### 2.1 Private Git History Archive

Per [Audit C](audit-c.md) (§1, §4), the existing Git history **must not** be published:
- Personal Gmail (`r***@gmail.com`) appears in 524 authored commits on `main` (592 across `--all`).
- 1,154 historical `plans/` paths and 120 historical `docs/` paths remain in history.
- Deleted commits contain live Vercel `team_`/`prj_` IDs, OAuth `client_id` (`876_ec...`), Supabase pooler host, DB backup path, and 1,997 `/root/...` paths.

**Required action before clean-history export:**
1. Archive the full current repository (all refs/tags) into a private read-only archive repository or encrypted `git bundle`.
2. Produce the public export strictly via `git archive` from the scrubbed consolidation commit (never copying `.git`).

### 2.2 Untracked / Gitignored Files on Operator Hosts

These files are gitignored (excluded by `git archive`) but present on operator hosts — never bundle or copy the workspace directory directly:
- `.env.local`, `.env.development.local`
- `apps/api/.env.development.local`, `apps/api/.env.supabase-stale-2026-11`
- `mcp/.env`, `mcp/.env.bak-netlify`, `mcp/.env.vercel-backup`
- `.vercel/project.json`
- `.claude/`, `.commandcode/`
- Untracked legacy `packages/` directory
- Untracked `plans/one-repo/` and untracked files under `plans/software-understanding/`

---

## 3. In-Place Scrub Status Before Clean-History Export

### 3.1 Completed in Phase 4 Publication Clean-Up (This Pass)

- **Operator machine paths genericized (code comments & test fixtures):**
  - `cli/src/daemon/accounts.ts:528` (`~/agy2-home`)
  - `cli/src/end-reason.ts:142,146` (genericized comment paths and removed hardcoded `projects.87six.dev` from refusal regex)
  - `cli/src/end-reason.test.ts` (`/workspace/...`, `/usr/local/bin/eight76`)
  - `cli/src/daemon/usage-preflight-command.test.ts` (live-check test now uses `process.env.EIGHT76_USAGE_LIVE_HOME || homedir()` with `join(liveHome, ...)`)
  - `cli/src/daemon/stop-rules.test.ts`, `cli/src/daemon/observer.test.ts`, `cli/src/integration/setup-mcp-name.test.ts`, `cli/src/guidance-archive.test.ts`, `cli/src/guidance-sync.test.ts`, `cli/src/daemon/taps/codex-stream.test.ts` (`/home/dev/...`, `/workspace/project/...`)
  - `mcp/src/test-support/no-leaked-daemon.test.ts`, `mcp/src/client-identity.test.ts` (`/workspace/...`)
  - `sdk/src/agent-daemon/clean-env.test.ts`, `sdk/src/agent-daemon/client.ts` (`/home/dev/...`, `~/.876/daemon`)
- **Fixtures & internal hostnames/IDs scrubbed:**
  - `mcp/src/__fixtures__/docs/docs-resource-typedoc.json` (scrubbed `projects/876-projects/...`, `876-workspace/876-projects`, commit SHA `e9e55d1b...`, and deleted internal `docs/` entries)
  - `sdk/src/runtime/__fixtures__/cline/native-store.json` (anonymized paths, git URL, branch, session IDs, SHAs, and thinking text)
  - `sdk/src/runtime/__fixtures__/opencode/native-store.json` (anonymized live `prj_`/`iss_`/`hses_` IDs, `/root/projects/876`, internal brief text, and monorepo diffs)
  - `cli/src/project-manifest.test.ts` (replaced live `org_` ID with synthetic `org_00000000000000000000000000000001`)
  - `src/features/fleet/fleet-fixtures.ts`, `src/features/fleet/fleet-model.ts`, `src/features/fleet/fleet-model.test.ts`, `src/features/fleet/fleet-page.test.tsx`, `src/features/agents/agents-page.fleet.test.tsx`, `src/features/agents/fleet/group-by-machine.test.ts`, `src/features/agents/fleet/session-fleet-line.test.tsx` (`worker-1`, `worker-2`, `account-2`)
  - `apps/api/src/modules/delivery/__tests__/delivery.machine-repository.test.ts`, `delivery.machine.test.ts`, `delivery.fleet-cleanup.test.ts`, `delivery.runtime-service.test.ts` (`worker-1`, `worker-2`)
  - `mcp/src/fleet.test.ts`, `sdk/src/machines.test.ts` (`worker-1`, `worker-2`, `claude-alt`)
  - `cli/src/daemon/fleet-command.test.ts`, `preflight.test.ts`, `usage-preflight.test.ts`, `quota-parsers.test.ts`, `run-command.test.ts`, `cli/src/guard/busy.test.ts`, `cli/src/guard/guard.test.ts`, `cli/src/daemon/__tests__/fleet-acceptance.{heavy,usage}.integration.test.ts`, `cli/src/daemon/__tests__/acceptance/{t3-phone,deploy-lock-two-machines,shared-account-two-machines,human-claude-tmux}.sh` (`worker-1`, `worker-2`, `worker2`, `account-2`)

### 3.2 Remaining In-Place Scrubs (Owned by Other Phases / Follow-Up Phase 4 Work)

| Area | Files & Lines | Required Change | Owner |
| --- | --- | --- | --- |
| Hardcoded hosted URL defaults | `cli/src/integration/connect.ts:34`, `cli/src/integration/credentials.ts:22-23`, `mcp/src/config.ts:18` (`mcp/.env.example:3`, `mcp/README.md:70`, `mcp/src/config.test.ts:32`), `apps/api/src/modules/agent-sessions/agent-session.service.ts:694`, `sdk/src/plans.ts:427` (`sdk/src/agent-brief.test.ts:113,115`), `src/app/(app)/issues/[issueRef]/_components/issue-detail-data.tsx:170` (`src/features/projects/components/issue-agent-actions.test.tsx:11`), `cli/src/release.ts:233` (`cli/src/release.test.ts:429,594`) | Replace hardcoded `projects.87six.dev`, `projects.876.dev`, `876-projects.vercel.app`, and `876-projects-api.vercel.app` defaults with installation-configured origins or localhost defaults. | Phase 1 |
| Prisma historical seed exception | `apps/api/prisma/migrations/20261013060000_project_identity/migration.sql:6-9` | Remove hardcoded production `prj_<32ch>` `UPDATE` while keeping DDL at lines 1–4 byte-identical; rehearse checksum exception on restored hostbox DB per Plan migration procedure. | Phase 4 (migration rehearsal) |
| Sentry org/project coupling | `next.config.ts:138-145` | Replace hardcoded `org: 'efesto'`, `project: '876-projects'` with `process.env.SENTRY_ORG` / `process.env.SENTRY_PROJECT` or conditional wrapping when Sentry env vars are set. | Phase 4 (build/release) |
| Internal brand cookie/UI strings | `sdk/src/shared/core/auth/return-to.ts:3`, `sdk/src/shared/core/auth/email-verification-challenge.ts:9,11`, `src/components/ui/auth/components.tsx:59-60,145` | Coordinate with hosted session contract before renaming `efesto_auth_return_to`, `efesto:auth:email-verification-challenge`, `efesto`, and `876.dev`. | Phase 1 / Phase 3 / Phase 4 |
| Contributor & security docs | `README.md:13-15,31`, `CONTRIBUTING.md:8,31`, `SECURITY.md:7` | Update `README.md` and `CONTRIBUTING.md` for standalone OSS (remove internal `PROJ` / Supabase / stale `src/server` / extraction references); confirm public GitHub repo URL in `SECURITY.md`. | Phase 4 (contributor material) |
| GitHub workflow & ignore clean-up | `.github/workflows/projects-migrations.yml:18,33,50`, `.gitignore:75,131` | Remove `.agents/rules/database-schema.md` path triggers and old hardcoded base SHA `714672e0...` from `projects-migrations.yml`; remove `!.876/project.json` from `.gitignore`. | Phase 4 (CI & export) |
| Legacy multi-account alias conventions (review) | `cli/src/daemon/machine.ts:64-65`, `cli/src/daemon/accounts.ts:555,642`, `cli/src/daemon/observer.ts:58` | Home-relative `agy2-home`/`agy3-home` discovery and `claude2` binary-name alias contain no `/root/` paths or hostnames, but confirm before public release whether to retain them for backward compatibility with existing operator profiles or retire them in favor of generic config-driven detection. | Phase 4 (naming review) |

---

## 4. Pre-Publication Clean-History Export Verification Gate

Before flipping the clean-history repository to public:
1. Archive the full private Git graph (all refs/tags) and verify restore of the archive bundle.
2. Complete all removals in §1 and remaining scrubs in §3.2 on the consolidation branch.
3. Export the scrubbed tracked tree via `git archive` (never copying `.git`, `.env*`, `.vercel`, `.claude`, `.commandcode`, or untracked `packages/`).
4. Initialize a fresh repository (`git init`) with a single clean initial commit using the organization/public author and committer identity (verify zero personal email addresses in `git log --format="%ae %ce"`).
5. Run independent secret scanners (`gitleaks detect --no-git` and `trufflehog filesystem`) on the exported tree and on packaged SDK/CLI/MCP outputs, plus binary asset and `pnpm-lock.yaml` inspection.
6. Run a final grep gate confirming zero hits for `hz-main`, `hz-agents`, `foxy-boxy`, `hostbox`, `claudebox`, `87six.dev`, `876-projects.vercel.app`, `876-projects-api.vercel.app`, `efesto`, `sslip.io`, `supabase.co`, `/root/projects`, `/root/agy`, `org_[0-9a-f]{16}`, `prj_[0-9a-f]{16}`, `team_[A-Za-z0-9]{16}`, and personal email domains.
7. Enable GitHub Secret Scanning, Push Protection, and a CI `gitleaks` workflow before making the repository public.

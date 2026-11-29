# PROJ-188 Phase 4 — Publication Inventory

- **Issue:** PROJ-188 — Audit what blocks one open-source Projects repo
- **References:** [Audit C](audit-c.md) (§1, §3, §4, §6) · [Consolidation Plan](plan.md) (Phase 4)
- **Branch and base:** `feat/proj-188-one-open-source-repo`, 6,895 tracked paths (`git ls-files | wc -l`)
- **Date:** 2026-11-29 (replaces the 2026-11-28 draft)
- **Purpose:** Classify every tracked path for the clean-history public export (`git archive` → orphan initial commit), and record `file:line` evidence for each 876-specific origin, live internal ID, private hostname, captured fixture and secret-shaped string that is still present.

> **Status:** nothing in §4 or §5 has been deleted or moved yet. Archival and removal happen in the final Phase 4 export, after the Phase 1–3 cutover work and `plan.reconcile` (`dryRun`) confirm the records are imported. §3 is the work list for the remaining in-place edits.

---

## 1. How every path was classified

Each tracked path gets exactly one class:

| Class               | Meaning for the export                                                                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **publish**         | Ships in the clean-history export unchanged.                                                                                                         |
| **genericize**      | Ships after an in-place edit that removes a 876-specific origin, live ID, private hostname, operator path, captured fixture or internal doc pointer. |
| **archive-private** | Moves to the private archive/ops repository; absent from the export.                                                                                 |
| **remove**          | Deleted; nothing worth keeping.                                                                                                                      |

Commands used for the counts and the evidence below:

```sh
git ls-files | wc -l
git ls-files | awk -F/ '{print $1}' | sort | uniq -c
git grep -I -n -E '<pattern>' -- . ':!plans/' ':!.agents/'
```

**Totals:** 6,407 publish · 46 genericize · 418 archive-private · 24 remove = **6,895**.

| Area                |   Tracked |   publish | genericize | archive-private | remove |
| ------------------- | --------: | --------: | ---------: | --------------: | -----: |
| `src/**`            |     2,802 |     2,788 |         14 |               0 |      0 |
| `apps/api/**`       |     1,983 |     1,973 |          8 |               2 |      0 |
| `sdk/**`            |     1,043 |     1,036 |          7 |               0 |      0 |
| `cli/**`            |       307 |       303 |          4 |               0 |      0 |
| `plans/**`          |       292 |         0 |          0 |             292 |      0 |
| `mcp/**`            |       246 |       241 |          3 |               2 |      0 |
| `.agents/**`        |        82 |         0 |          0 |              82 |      0 |
| `scripts/**`        |        55 |        31 |          2 |              19 |      3 |
| root files          |        29 |        20 |          6 |               3 |      0 |
| `spikes/**`         |        20 |         0 |          0 |               0 |     20 |
| `verification/**`   |        17 |         0 |          0 |              17 |      0 |
| `public/**`         |         7 |         7 |          0 |               0 |      0 |
| `tests/**`          |         4 |         4 |          0 |               0 |      0 |
| `.github/**`        |         3 |         2 |          1 |               0 |      0 |
| `.changeset/**`     |         2 |         1 |          1 |               0 |      0 |
| `.876/project.json` |         1 |         0 |          0 |               0 |      1 |
| `deploy/**`         |         1 |         0 |          0 |               1 |      0 |
| `.githooks/**`      |         1 |         1 |          0 |               0 |      0 |
| **Total**           | **6,895** | **6,407** |     **46** |         **418** | **24** |

### 1.1 publish

Everything not named in §3–§5 is publish. That is the product itself: `src/**` (Next.js app), `apps/api/**` (Express API, Prisma schema and 249+ migrations), `sdk/**`, `cli/**`, `mcp/**`, `public/**`, `tests/**`, `public` assets, `.githooks/commit-msg`, `LICENSE` (AGPL-3.0-only), `GLOSSARY.md`, `.env.development` (loopback URLs only), `.gitignore`, `.prettierrc`, `.prettierignore`, `components.json`, `eslint.*`, `postcss.config.mjs`, `runtime.browser.config.ts`, `server.js`, `tsconfig.json`, `vitest.*.config.ts`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`.

The product name "876 Projects" and the `@876/*` package scope are the published product identity, not an internal reference. Product text such as `cli/README.md:164` ("Delegation in 876 Projects is handled by two first-class paths") describes the running app and stays.

### 1.2 genericize — the 46 paths

Each path ships after one of the edits in §3:

- **Contributor material (3):** `README.md`, `CONTRIBUTING.md`, `SECURITY.md` — rewritten in this Brief.
- **Configuration and runtime (5):** `next.config.ts` (Sentry org), `vercel.ts` (hosted project name), `sdk/src/shared/core/auth/return-to.ts` and `email-verification-challenge.ts` (branded cookie and storage keys), `src/components/ui/auth/components.tsx` (brand links and strings).
- **Docs and packaging (11):** `.env.example`, `apps/api/.env.example`, `apps/api/README.md`, `mcp/README.md`, `cli/README.md`, `sdk/README.md`, `sdk/src/shared/account/README.md`, `.changeset/README.md`, `.github/workflows/projects-migrations.yml`, `scripts/876-projects-mcp`, `scripts/agent-tools/README.md`.
- **Database (1):** `apps/api/prisma/migrations/20261013060000_project_identity/migration.sql`.
- **Tests and fixtures (26):** `cli/src/integration/mcp-loading.test.ts`, `cli/src/release.test.ts`, `cli/src/daemon/__tests__/incident-replay.integration.test.ts`, `mcp/src/guidance-tools.test.ts`, `mcp/src/handlers.delivery.test.ts`, `sdk/src/agent-brief.test.ts`, `sdk/src/docs-markdoc/validate.test.ts`, `sdk/src/product.test.ts`, `src/app/callback/route.test.ts`, `src/app/api/projects/[projectId]/docs/llms.txt/route.test.ts`, `src/components/ui/components/rich-text-editor.test.tsx`, `src/components/ui/components/sidebar-user-menu.test.tsx`, `src/features/delivery/lib/load-run-detail.test.tsx`, `src/features/projects/components/issue-agent-actions.test.tsx`, the seven `src/features/docs/**` suites (`docs-llms-txt`, `docs-markdown`, `components/docs-reference`, `components/docs-units`, `components/docs-continuous-reader`, `components/docs-scroll-context`, `markdoc/markdoc-renderers`), and the five API suites `code.webhooks`, `delivery.historical.integration`, `development-links.github`, `docs.markdoc-validation`, `docs.reference-generators`.

### 1.3 archive-private — the 418 paths

| Group                                                  | Files | Destination                                 |
| ------------------------------------------------------ | ----: | ------------------------------------------- |
| `plans/**` (7 folders incl. this one)                  |   292 | 876 Projects records + private archive repo |
| `.agents/**` (`adr/` 16, `rules/` 57, `skills/` 9)     |    82 | Private archive / guidance catalog          |
| `verification/**`                                      |    17 | Private archive / QA                        |
| `scripts/**` (see §4.1)                                |    19 | Private ops repo                            |
| `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`                  |     3 | Private archive                             |
| `apps/api/scripts/hosted-providers-{hooks,loader}.mjs` |     2 | Retire after Phase 3                        |
| `mcp/scripts/hosted-mcp-{hooks,loader}.mjs`            |     2 | Retire after Phase 3                        |
| `deploy/876-hosted.env.example`                        |     1 | Private hosted repo                         |

### 1.4 remove — the 24 paths

`spikes/**` (20), `scripts/audit-876-coupling.mjs`, `scripts/check-instructions.mjs`, `scripts/check-instructions.test.mjs`, `.876/project.json`.

---

## 2. In-place scrubs already landed on this branch

These were checked with `git grep` and are no longer findings:

- Runtime origin defaults are local: `sdk/src/shared/projects-origins.ts:1` (`http://localhost:4030`), consumed by `cli/src/integration/credentials.ts:23-24` and `mcp/src/config.ts:14`. No `projects.87six.dev`, `projects.876.dev`, `876-projects.vercel.app` or `876-projects-api.vercel.app` default remains in runtime code.
- No `hostbox`, `hz-main`, `hz-agents`, `foxy-boxy`, `claudebox`, `87six.dev`, `sslip.io`, `supabase.co` or `neon.tech` remains outside `plans/**`, `.agents/**` and the files in §4.1.
- Fleet fixtures use `worker-1` / `worker-2` / `account-2` (`src/features/fleet/fleet-fixtures.ts`, delivery, MCP, SDK and CLI tests).
- Captured agent fixtures are anonymized: `sdk/src/runtime/__fixtures__/cline/native-store.json:28,447` and `opencode/native-store.json` use `example/example-repo` and no live IDs; `mcp/src/__fixtures__/docs/docs-resource-typedoc.json` has zero `876-projects` hits.
- `cli/src/project-manifest.test.ts:37,51` uses the synthetic `org_00000000000000000000000000000001`.
- No `/root/` path remains outside `scripts/fleet-reap/**` and one CLI test (§3.2).

---

## 3. Genericize register — evidence still present

### 3.1 Runtime code and configuration

| Location                                                                       | Present                                                          | Required change                                                                                                                                                     |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `next.config.ts:139-140`                                                       | `org: 'efesto'`, `project: '876-projects'` in `withSentryConfig` | Read `process.env.SENTRY_ORG` / `SENTRY_PROJECT`, or wrap only when both are set.                                                                                   |
| `sdk/src/shared/core/auth/return-to.ts:3`                                      | `AUTH_RETURN_TO_COOKIE = 'efesto_auth_return_to'`                | Rename to a product-neutral cookie, or make the name configurable; update `src/app/callback/route.test.ts:78,172,182,187,217,257,324,337`.                          |
| `sdk/src/shared/core/auth/email-verification-challenge.ts:9,11`                | `'efesto:auth:email-verification-challenge[:v1]'`                | Same rename; keep the legacy key readable for one release if a migration is wanted.                                                                                 |
| `src/components/ui/auth/components.tsx:59-60`                                  | `https://876.dev/privacy`, `https://876.dev/terms`               | Take footer links from configuration; default to the repository or omit.                                                                                            |
| `src/components/ui/auth/components.tsx:140,145`                                | `&copy; 876 Platforms`, brand span `efesto`                      | Replace with the product name or configuration value.                                                                                                               |
| `apps/api/prisma/migrations/20261013060000_project_identity/migration.sql:6-9` | `UPDATE projects_projects … WHERE id = 'prj_<32 hex>'`           | Delete lines 6–9 only; keep the DDL at lines 1–4 byte-identical and follow the migration rehearsal in [plan.md](plan.md#merge-the-migration-history-safely) step 2. |
| `vercel.ts:2`                                                                  | Comment `… only on 876-projects-api`                             | Reword generically, or move the file to the private deployment repo.                                                                                                |

### 3.2 Tests and fixtures

| Location                                                                                                                            | Present                                                          | Required change                                      |
| ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------- |
| `cli/src/integration/mcp-loading.test.ts:17`                                                                                        | `/root/.local/bin/876-projects-mcp`                              | Use `/home/user/.local/bin/876-projects-mcp`.        |
| `cli/src/release.test.ts:429`                                                                                                       | `originUrl: 'https://projects.876.dev'`                          | Use `https://projects.example.com`.                  |
| `sdk/src/agent-brief.test.ts:113,115`                                                                                               | `https://876-projects.vercel.app`                                | Use `https://projects.example.com`.                  |
| `src/features/projects/components/issue-agent-actions.test.tsx:11`                                                                  | `https://876-projects.vercel.app/issues/BILL-100`                | Same.                                                |
| `src/components/ui/components/sidebar-user-menu.test.tsx:22,30`                                                                     | `https://876-app.vercel.app/`                                    | Same.                                                |
| `src/components/ui/components/rich-text-editor.test.tsx:212`                                                                        | `https://876.dev/pay`                                            | Same.                                                |
| `src/app/callback/route.test.ts:78,172,182,187,217,257,324,337`                                                                     | `efesto_auth_return_to` cookie assertions                        | Follow the rename in §3.1.                           |
| `sdk/src/product.test.ts:28`                                                                                                        | Guard regex contains `efesto`                                    | Drop the brand token from the guard once §3.1 lands. |
| `apps/api/src/modules/code/__tests__/code.webhooks.test.ts:413,459,478,491,601,623,666,698,720,777,798,851,873,903,925,932,965,987` | `github.com/876-workspace/876`, `fullName: '876-workspace/876'`  | Use `example/example-repo`.                          |
| `apps/api/src/modules/delivery/__tests__/delivery.historical.integration.test.ts:22`                                                | `https://github.com/876-workspace/876/pull/832`                  | Same.                                                |
| `apps/api/src/modules/development-links/__tests__/development-links.github.test.ts:24,51,57,77,92,102,121,133,138`                  | `876-workspace/876`                                              | Same.                                                |
| `mcp/src/guidance-tools.test.ts:179`                                                                                                | `github.com/876-workspace/876/pull/832`                          | Same.                                                |
| `mcp/src/handlers.delivery.test.ts:2034,2054,2063`                                                                                  | `github.com/876-workspace/876/pull/727`                          | Same.                                                |
| `src/features/delivery/lib/load-run-detail.test.tsx:226`                                                                            | `github.com/876-workspace/876/tree/feature/inventory`            | Same.                                                |
| `apps/api/src/modules/docs/__tests__/docs.reference-generators.test.ts:36,138,181`                                                  | `https://api.876.dev`                                            | `https://api.example.com`.                           |
| `apps/api/src/modules/docs/__tests__/docs.markdoc-validation.test.ts:266`                                                           | `https://api.876.dev/v1/customers` next to a fake `sk_live_` key | Same; keep the fake key as the lint fixture.         |
| `sdk/src/docs-markdoc/validate.test.ts:78,158,1439,1441`                                                                            | `docs.876.dev`, `support@876.dev`, `api.876.dev`                 | `example.com`.                                       |
| `src/app/api/projects/[projectId]/docs/llms.txt/route.test.ts:73,234,242`                                                           | `https://projects.876.dev`                                       | `https://projects.example.com`.                      |
| `src/features/docs/docs-llms-txt.test.ts:257,271,275,283,287,288,292,300,320,326,338,353,363-364`                                   | `https://projects.876.dev`                                       | Same.                                                |
| `src/features/docs/docs-markdown.test.ts:84-85`                                                                                     | `https://docs.876.dev/`                                          | Same.                                                |
| `src/features/docs/components/docs-reference.test.tsx:379,402,416,474,479,495,522`                                                  | `api.876.dev`, `storybook.876.dev`                               | Same.                                                |
| `src/features/docs/components/docs-units.test.tsx:425-426,457,482,588,613,645`                                                      | `api.876.dev`, `a@876.dev`                                       | Same.                                                |
| `src/features/docs/components/docs-continuous-reader.test.tsx:571`                                                                  | `api.876.dev`                                                    | Same.                                                |
| `src/features/docs/components/docs-scroll-context.test.tsx:811,856,871`                                                             | `api.876.dev`                                                    | Same.                                                |
| `src/features/docs/markdoc/markdoc-renderers.test.tsx:441,926,1081,1110,1145`                                                       | `api.876.dev`, `support@876.dev`                                 | Same.                                                |

### 3.3 Contributor, packaging and CI material

| Location                                                           | Present                                                                                                                            | Required change                                                                                         |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `README.md` (previous text)                                        | "Work is tracked in 876 Projects (project PROJ)", extraction history, "never point them at Supabase", "documented in 876 Projects" | Rewritten in this Brief (§6 of the Brief, delivered).                                                   |
| `CONTRIBUTING.md` (previous text)                                  | Stale `src/server` API path, hosted-database warning, dangling "See development and deployment."                                   | Rewritten.                                                                                              |
| `SECURITY.md` (previous text)                                      | `github.com/876-workspace/876-projects/security/advisories/new`                                                                    | Rewritten with the public repository URL as the only open item.                                         |
| `apps/api/.env.example:38,41`                                      | "See the self-hosting guide in 876 Projects"                                                                                       | Point at `README.md` in this repository.                                                                |
| `apps/api/README.md:5,143,146`                                     | "See development and Vercel settings", "The Vercel project `876-projects-api`"                                                     | Describe the deployment target generically; keep `PROJECTS_DEPLOY_TARGET`.                              |
| `mcp/README.md:22`                                                 | Link to `../plans/mcp-tool-surface/decisions/D07-budgets-are-tests.md`                                                             | State the budget rule inline; the `plans/` tree archives.                                               |
| `cli/README.md:31,33`                                              | "the agent-connect skill in 876 Projects", "architecture page in 876 Projects"                                                     | Link to this repository's docs or remove the pointer.                                                   |
| `sdk/README.md:53-56,60,66`                                        | "transitional hosted surface until migration phase M6", "folded internal packages", "See development"                              | Describe the SDK as released; drop phase and folding language.                                          |
| `sdk/src/shared/account/README.md:5,13,109`                        | `@876/workspace/session`, `app.876.dev`, `src/server/providers/account/`                                                           | Keep as a contract note without the internal host and package name, or archive with the folded surface. |
| `.changeset/README.md:3`                                           | `../.agents/rules/releases.md`                                                                                                     | Replace with a short release note in this repository.                                                   |
| `.github/workflows/projects-migrations.yml:17,31`                  | `.agents/rules/database-schema.md` path trigger                                                                                    | Remove both triggers.                                                                                   |
| `.github/workflows/projects-migrations.yml:48`                     | `PROJECTS_MIGRATION_BASE` falls back to the frozen commit `714672e0ec51095e7c20e2c8f53954189945031d`                               | Drop the frozen SHA; the fresh history has no such commit.                                              |
| `scripts/876-projects-mcp:22`                                      | `PROJECTS_MCP_REMOTE:-https://github.com/876-workspace/876-projects.git`                                                           | Point at the public remote or require `PROJECTS_MCP_REMOTE`.                                            |
| `scripts/agent-tools/README.md:6`                                  | "Decision: plan agent-delegation D12 in 876 Projects"                                                                              | State the rule inline.                                                                                  |
| `cli/src/daemon/__tests__/incident-replay.integration.test.ts:3,6` | Internal plan, brief and report names                                                                                              | Describe the suite without the internal plan names.                                                     |
| `.changeset/config.json:7`                                         | `"access": "restricted"`                                                                                                           | Set `public` before the first public package release.                                                   |

---

## 4. Archive-private register

### 4.1 `scripts/**` (19 files)

| Path(s)                                                                                                                         | Files | Evidence                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------- | ----: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/fleet-reap/**`                                                                                                         |     6 | `scripts/fleet-reap/README.md:3` names `hz-main`/`foxy-boxy`; `:39-40` set `/root/wt` and `/var/log/fleet-reap.log`; `fleet-reap.test.sh:140,151` use `/root/projects/876-projects/...`. |
| `scripts/claude/allow-orchestrator-auto-mode.{sh,test.py}`                                                                      |     2 | `allow-orchestrator-auto-mode.sh:41-43` name `876-workspace/876-projects`, `/tmp/orch/mcp-call.mjs` and Vercel production deploys.                                                       |
| `scripts/fixtures/hosted-extension/**`                                                                                          |     6 | Build-time hosted app extension fixtures; retire with the substitution in Phase 3.                                                                                                       |
| `scripts/hosted-substitution-rule.{mjs,d.mts}`                                                                                  |     2 | Build-time hosted substitution rule; retire with Phase 3.                                                                                                                                |
| `scripts/verify-hosted-composition.mjs`, `scripts/verify-extension-slots.mjs`, `scripts/verify-hosted-provider-composition.mjs` |     3 | Hosted composition verifiers; keep only a provider-contract verifier if one is still needed.                                                                                             |

### 4.2 Other archived material

| Path(s)                                                | Files | Evidence                                                                                                                                                                                                                                                 |
| ------------------------------------------------------ | ----: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plans/**`                                             |   292 | `plans/live-view-clarity/plan.md:9,24` name `hz-main`, `foxy-boxy` and `hostbox`; `plans/software-understanding/manifest.json:6-7` carries live `org_`/`prj_` IDs; runbooks and reports repeat live IDs, `/root/...` paths and private service topology. |
| `.agents/**`                                           |    82 | `.agents/skills/deployment/references/procedure.md:48-52` (Vercel Hobby workaround), `.agents/skills/delegation/references/cli.md:88-89` (`876-workspace`, Sentry `org: efesto`), internal platform boundaries and monorepo policy.                      |
| `verification/**`                                      |    17 | `verification/design-specimen.browser.test.tsx:131` embeds `Efesto Technologies`; the rest are internal visual/browser harnesses.                                                                                                                        |
| `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`                  |     3 | Internal ownership, `fleet-reap`, Vercel/Cloudflare records and `.agents/` routing. Replace with a minimal contributor `AGENTS.md` only if the export wants one.                                                                                         |
| `deploy/876-hosted.env.example`                        |     1 | Documents the private hosted distribution, hosted provider selectors and app-switcher origins; the standalone `.env.example` files stay.                                                                                                                 |
| `apps/api/scripts/hosted-providers-{hooks,loader}.mjs` |     2 | Dev-time counterpart of the hosted provider substitution; retire after Phase 3.                                                                                                                                                                          |
| `mcp/scripts/hosted-mcp-{hooks,loader}.mjs`            |     2 | Same for the MCP extension substitution.                                                                                                                                                                                                                 |

### 4.3 Downstream edits required by the archival

- `package.json:17-19` — remove `test:spikes`, `test:spikes:browser`, `spikes:bundle`.
- `package.json:22` — remove `check:instructions`.
- `package.json:26` — remove `verify:extension-slots` if the verifier retires.
- `.github/workflows/projects-migrations.yml:17,31` — remove `.agents/` triggers (also §3.3).
- `apps/api/package.json:7` and `mcp/package.json:17,21` — drop `--import ./scripts/hosted-*-loader.mjs` when the loaders retire.
- `.gitignore:75` — remove `!.876/project.json`.
- `pnpm-workspace.yaml` — no change; `apps/*`, `sdk`, `mcp`, `cli` all publish.

---

## 5. Remove register

| Path(s)                                                                 | Files | Evidence                                                                                                                                                                     |
| ----------------------------------------------------------------------- | ----: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `spikes/**`                                                             |    20 | `spikes/README.md:4` states neither prototype is imported by production code; `spikes/hosted-composition/private-{extensions,providers}.*` are private composition sketches. |
| `.876/project.json`                                                     |     1 | `:2` holds the live production `org_<32 hex>` and project key `PROJ`.                                                                                                        |
| `scripts/audit-876-coupling.mjs`                                        |     1 | `:21,132` enumerate `efesto` and every private 876 platform service; obsolete once consolidation completes.                                                                  |
| `scripts/check-instructions.mjs`, `scripts/check-instructions.test.mjs` |     2 | Validator for the `.agents/` rules and the internal `AGENTS.md` routing table.                                                                                               |

---

## 6. Secret-shaped strings: verified synthetic

`git grep` finds 113+ secret-shaped matches across the tracked tree. Every one inspected is a redaction pattern, a lint fixture or a fake key in a test:

| Pattern                         | Examples                                                                                                                                                                        | Verdict                                                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `ghp_*`                         | `apps/api/src/modules/reviews/reviews.service.test.ts:722` (`'ghp_' + 'A'.repeat(36)`), `cli/src/guidance-archive.test.ts:12`, `mcp/src/capture/transcript-redactor.test.ts:35` | Fake tokens; several are the redactor's own detection patterns (`apps/api/src/modules/reviews/reviews.secrets.ts:10`). |
| `AKIA*`                         | `mcp/src/capture/transcript-redactor.test.ts:36` (`AKIA1234567890ABCDEF`), `sdk/src/agent-activity.test.ts:22`                                                                  | Fake. `AKIA` also appears as the AWS-key regex in `cli/src/daemon/profiles.ts:61`.                                     |
| `sk_live_*` / `sk-*`            | `apps/api/src/modules/docs/__tests__/docs.markdoc-validation.test.ts:266`, `cli/src/daemon/taps/end-class.test.ts:81`                                                           | Fake, and used to prove the docs lint rejects secrets.                                                                 |
| `876_sk_*`                      | `cli/src/integration/connect.test.ts:620,705,728,732,739,755`, `cli/src/integration/doctor.test.ts:122,133,162-165`                                                             | Fake key shapes in CLI credential tests.                                                                               |
| `-----BEGIN … PRIVATE KEY-----` | `apps/api/src/modules/customers/__tests__/handover.test.ts:623`, `mcp/src/docs-collectors.test.ts:239`                                                                          | Truncated fake key bodies inside rejection tests.                                                                      |
| `eyJ*` JWTs                     | none live                                                                                                                                                                       | All matches are constructed in tests.                                                                                  |
| Personal email                  | `gmail.com` and `hotmail.com` searches return zero outside `plans/**`                                                                                                           | Clean.                                                                                                                 |

Tracked env files (`.env.development`, `.env.example`, `apps/api/.env.example`, `mcp/.env.example`, `deploy/876-hosted.env.example`) contain only empty variables and loopback URLs. The 86 `postgresql://` matches are loopback or placeholder credentials (`postgres@127.0.0.1:55438`, `test:test`, `db.example.test`).

`gitleaks` and `trufflehog` are still not installed on this machine; the independent scan of the export remains an export-gate step (§8).

---

## 7. Untracked host files and Git history

Neither is ever exported, and neither may be copied by hand.

### 7.1 Private Git history

The current graph must not be published (Audit C §1, §4): personal Gmail authorship on 524 `main` commits, 1,154 historical `plans/` paths, 120 historical `docs/` paths, and deleted commits carrying Vercel `team_`/`prj_` IDs, an OAuth `client_id`, a Supabase pooler host, a database backup path and 1,997 `/root/...` paths. Archive all refs and tags privately, then export with `git archive` only.

### 7.2 Gitignored files on operator hosts

`.env.local`, `.env.development.local`, `apps/api/.env.development.local`, `apps/api/.env.supabase-stale-2026-11`, `mcp/.env`, `mcp/.env.bak-netlify`, `mcp/.env.vercel-backup`, `.vercel/project.json`, `.claude/`, `.commandcode/`, the untracked legacy `packages/` directory, and the untracked files under `plans/`.

---

## 8. Export gate

1. Archive the private Git graph (all refs and tags) and verify the bundle restores.
2. Land §3 genericize edits, §4 archival and §5 removals on this branch; finish the Phase 2/3 migration rehearsal first so the SQL seed exception has a tested procedure.
3. Run `plan.reconcile` (`dryRun`) and confirm zero unimported records before deleting `plans/`.
4. Export the scrubbed tree with `git archive` (never copy `.git`, `.env*`, `.vercel`, `.claude`, `.commandcode` or `packages/`).
5. `git init` a fresh repository and make one initial commit under the organization identity; verify `git log --format='%ae %ce'` has no personal address.
6. Run `gitleaks detect --no-git` and `trufflehog filesystem` over the export and the packaged SDK/CLI/MCP artifacts; inspect binary assets and `pnpm-lock.yaml`.
7. Grep gate — zero hits for `hz-main`, `hz-agents`, `foxy-boxy`, `hostbox`, `claudebox`, `87six.dev`, `876-projects.vercel.app`, `876-projects-api.vercel.app`, `876-app.vercel.app`, `876-workspace`, `efesto`, `sslip.io`, `supabase.co`, `neon.tech`, `/root/`, `org_[0-9a-f]{16,}`, `prj_[0-9a-f]{16,}`, `team_[A-Za-z0-9]{16,}`, `gmail.com`, `hotmail.com`.
8. Enable GitHub Secret Scanning, push protection and a `gitleaks` CI job before the repository turns public.

---

## 9. Open questions

1. **Public brand domain.** `876.dev` appears in product copy and fixtures. Decide whether the public project keeps that domain, moves to a neutral example domain, or takes links from configuration (§3.1). Until decided, treat `876.dev` as genericize.
2. **Cookie and storage key rename.** `efesto_auth_return_to` and `efesto:auth:email-verification-challenge` are persisted browser keys. Renaming needs a one-release legacy read path or a coordinated cutover with any hosted deployment.
3. **`vercel.ts`.** Either ship a generic Vercel template or move the file to the private deployment repository; the file is small but names the hosted project.
4. **`sdk/src/shared/account/README.md`.** Keep a scrubbed contract note or archive it with the folded hosted surface. It documents a package that does not ship in this repository.
5. **Contributor docs destination.** `README.md`, `CONTRIBUTING.md` and `SECURITY.md` now describe the repository itself; confirm the public repository URL for `SECURITY.md` and whether a public docs site exists to link instead of internal 876 Projects pages.

## Owner decisions after the export dry run (2026-11-29)

- **Efesto branding (export finding F3): approved, keep as is.** "Efesto application integration" in `apps/api/src/modules/delivery-library/catalog/seed.ts`, `src/features/delivery-library/catalog-view.tsx` and `apps/api/src/modules/delivery-library/__tests__/catalog-api.test.ts` is intended product branding for the parent company, not private information. Export scans treat `efesto` hits as approved.
- **Seed exception form:** use the literal deletion of lines 6–9 of `20261013060000_project_identity/migration.sql`, keeping blank line 5, as this inventory specifies. The approved checksum pair is original `f5ef93374489d08c1960e52b2ebcf86ba5a2c6bf2912ef2daab2a5c893d2e531`, sanitized `2534dda3ffd905bdfa547feb098ee6fbca0c639d068c05ba75d0920d3557f8f5`.

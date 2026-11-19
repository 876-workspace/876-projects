---
title: GitHub development links, formal publication, and webhook ingress
summary: Internal architecture for GitHub App credentials, HMAC webhook processing, magic-word resolution, automation precedence, and formal publication recovery.
layer: internals
kind: architecture
sources:
  - apps/api/src/modules/code/code.ingress.ts
  - apps/api/src/modules/code/code.routes.ts
  - apps/api/src/modules/code/code.processor.ts
  - apps/api/src/modules/development-links/magic-words.ts
  - apps/api/src/modules/development-links/development-links.service.ts
  - apps/api/src/modules/development-links/smart-commits.ts
  - apps/api/src/modules/development-links/team-new.ts
  - apps/api/src/modules/external-work-items/github-publication.service.ts
  - apps/api/src/providers/github/github-issues.ts
  - sdk/src/formal-issue.ts
  - sdk/src/branch-name.ts
replaces:
  - /root/projects/876-projects/docs/projects/github-magic-words.md
  - /root/projects/876-projects/docs/architecture/projects-formal-github-issues.md
---

# GitHub development links, formal publication, and webhook ingress

Three API modules collaborate on GitHub integration: `apps/api/src/modules/code` owns webhook ingress and pull request state, `apps/api/src/modules/development-links` is the sole writer for branch/PR/commit/deployment links, and `apps/api/src/modules/external-work-items` owns formal GitHub Issue publication and synchronization.

## Webhook ingress and retention (`apps/api/src/modules/code`)

`POST /webhooks/github` (`code.routes.ts`, `code.ingress.ts`):

- Verifies `sha256=` HMAC over exact raw request bytes using `timingSafeEqual` before JSON parsing.
- Enforces `MAX_WEBHOOK_BYTES = 4 * 1024 * 1024` (**4 MiB**, matching the raw body parser and serverless request limit; larger GitHub payloads up to 25 MB require reconciliation).
- Accepts 14 event kinds (`issues`, `pull_request`, `push`, `create`, `delete`, `installation`, `installation_repositories`, `repository`, `pull_request_review`, `pull_request_review_comment`, `check_run`, `check_suite`, `deployment_status`, `issue_comment`); unknown events return `202` without creating a receipt.
- Extracts facts at receipt so raw PR bodies, commit messages, review text, and comment text are **never queued or stored** — only `{ identifier, tier, source }`, smart-commit commands, `{TEAM}-NEW` keys, states, logins, IDs, and timestamps survive.
- Deduplicates deliveries via durable receipts leased to one worker. `/internal/github/webhooks/process` accepts platform credentials or `CRON_SECRET`; `/internal/github/webhooks/retention` deletes processed receipts older than 30 days and clears older payloads.
- Pull request state (`CodePullRequest`, unique per repository and number) ignores events older than stored `updated_at`, treats `merged` as sticky, and updates check rollups only for the stored `headSha`. Reconcile endpoint `POST .../code/repositories/:repositoryId/pull-requests/:number/reconcile` uses the exact same state writers.
- Removed/suspended installations retain historical links and block provider writes with `projects/github-integration-removed`; repository renames rewrite stored URLs.

## Identifier resolution, tombstones, and automation rules

- **Resolver precedence (`combineReferences`):** `skip` wins over everything; otherwise `manual` wins; otherwise explicit magic-word sources (`title-keyword`, `body-keyword`, `commit-keyword`) form the pool and outrank bare identifiers (`generated-branch`, `branch`, `title`, `body`). Within the winning pool, highest tier (`closing` > `non-closing` > `relation`) wins, tie-broken by `SOURCE_ORDER` (`manual` > `generated-branch` > `branch` > `title` > `title-keyword` > `body-keyword` > `body` > `commit-keyword`). Manual links default to `relation` and are never reclassified by webhooks.
- **Single-query tenant resolution:** Candidates (capped at `MAX_REFERENCES_PER_OBJECT = 20`) resolve in one query against tenant project keys and `IssueIdentifierAlias`; unknown prefixes cost nothing and cross-tenant identifiers never resolve.
- **Tombstones:** Unlinking writes `DevelopmentLinkSuppression` for `(issue, object)` so replays stay unlinked; manual relink removes the tombstone.
- **Rule evaluation:** Development rules carry `mode` (`active | shadow`, created `shadow` disabled), `priority`, `teamId`, and `developmentConditions`. Anchored regex branch patterns are capped at 200 characters and validated at save against backreferences, lookarounds, nested/alternating repeated groups, repeats > 100, and > 3 unbounded quantifiers. Active and shadow rules select independently (one applied; `no-action` valid); `POST /automation-rules/preview` evaluates dry-run events. Every outcome writes one `AutomationRun` unique per `(rule, delivery, issue)` with `selectedReason` and `skipReason`; state writes run through the Issue service as actor `integration:github`.
- **Smart commits & opt-in writes (`GitHubProjectConfig`):** `linkbacksEnabled` (`<!-- 876-linkback:<issue> -->`), `cancelClosesPullRequests`, `smartCommitsEnabled` (deduplicated per `(tenantId, commitSha, issueId, command)` in `GitHubSmartCommitExecution`, resolved strictly through `GitHubUserLink` with tenant edit check), and `teamNewEnabled` (`referenceSource: 'team-new'`) all default to `false`. Missing GitHub write permission or removed installation records final audited outcomes (`issue.github_linkback`, `issue.github_cancel_closes_pull_request`) instead of infinite retries.

## Formal GitHub issue persistence and recovery

- **Secrets and App installation:** Server-side provider (`apps/api/src/providers/github/github-issues.ts`) reads `PROJECTS_GITHUB_APP_ID`, `PROJECTS_GITHUB_APP_PRIVATE_KEY` (PKCS#8 RSA PEM), and `PROJECTS_GITHUB_WEBHOOK_SECRET`, minting repository-ID-scoped installation tokens. Platform operators register installations via `PUT /v1/organizations/:organizationId/github/installation` (no browser route; cannot rebind tenants).
- **Reservation protocol (`ExternalPublication`):** Before remote creation, insert-on-conflict reservation plus compare-and-set claim admits one creator and appends an opaque hidden marker + formal schema version (embedding no tenant, user, or execution ID). Uncertain outcomes recover by querying the known number or scanning updated/closed repository issues for the token; unlinking keeps the reservation so subsequent publish recovers the same remote issue.
- **OpenAPI and MCP:** Runtime Zod contracts expose `GET /v1/organizations/:organizationId/github/openapi`. MCP exposes `github_issue` reads (`projects_read resource github_issue`), publication (`github_issue.publish` workflow), and `link`, `refresh`, `update`, and `unlink` actions via `projects_write`.
- **Database test harness:** `pnpm --filter @876/projects-api test:github-db` verifies PostgreSQL uniqueness, token claims, rollback, and webhook leases exclusively against loopback database `github_integration_test_20261003` on port `55438` (both `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` must target it for test migrations).

{% used-by targets=["feature:PROJ/github-magic-words-and-automation", "feature:PROJ/formal-github-issues"] %}
- GitHub webhook route `POST /webhooks/github` (`apps/api/src/http/routes.ts`).
- Issue sidebar external links, GitHub settings (`/settings/github`), and MCP `github_issue` operations.
{% /used-by %}

{% source path="apps/api/src/modules/code/code.ingress.ts" symbol="MAX_WEBHOOK_BYTES" role="enforcer" /%}
{% source path="apps/api/src/modules/code/code.routes.ts" role="owner" /%}
{% source path="apps/api/src/modules/development-links/magic-words.ts" symbol="MAX_REFERENCES_PER_OBJECT" role="owner" /%}
{% source path="apps/api/src/modules/development-links/smart-commits.ts" role="owner" /%}
{% source path="apps/api/src/modules/external-work-items/github-publication.service.ts" role="owner" /%}
{% source path="apps/api/src/providers/github/github-issues.ts" role="owner" /%}
{% source path="sdk/src/formal-issue.ts" role="owner" /%}
{% source path="sdk/src/branch-name.ts" role="owner" /%}

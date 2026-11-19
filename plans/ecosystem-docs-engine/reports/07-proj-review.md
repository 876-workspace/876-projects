# Phase 7 review: staged pages for PROJ and CLOUD

Reviewer: strict documentation reviewer (continuation of a review that was cut off by quota).
Scope: 47 staged Markdoc pages (PROJ 43, CLOUD 4) against `briefs/07-docs-migration-writer.md`, `research/docs-engine-spec.md` §1, §3 and §4.2, and the code. Edits were made only under `staging/PROJ` and `staging/CLOUD`. No 876 Projects tools were called and nothing was committed.

I could not tell which pages the earlier reviewer had already edited (there is no earlier review file). I re-read every page once and did not rewrite pages that were clean.

## Result

- 47 of 47 pages pass the Phase 5a validator, with 0 errors.
- 42 of 42 `rewrite` rows of PROJ and CLOUD in `research/inventory.md` are covered by a `replaces:` entry (checked mechanically against the inventory table).
- 10 pages were corrected, one fact at a time, against the code. The remaining 37 pages were read and spot-checked against code (constants, enums, command names, routes) with no defects found.

## Changes per page

| Page | Change | Why (code evidence) |
| --- | --- | --- |
| `CLOUD/guides/server-guidance-authoring-and-preview.md` | Added "Protected artifacts cannot be retired" to the retire step, "only the revision currently on canary can be promoted" to the promote step, and a troubleshooting row "Retire is refused". | `guidance.repository.ts` `release`: `retire` returns `protected` when `a.protected`; `promote-stable` returns `canary-required` unless the revision equals `canaryRevisionId`. |
| `CLOUD/internals/server-guidance-delivery-and-auth.md` | Added a "Release guards" bullet (canary-required, not-released on rollback, protected, idempotent replay without a second version bump). | Same function: `not-released` when rollback targets a revision never promoted or rolled back to stable; replay returns `replayed: true` with no audit or `bumpVersion`. |
| `PROJ/guides/agent-routing-and-route-health.md` | `effort` is no longer described as `low`, `medium` or `high` only. | `cli/src/daemon/profiles.ts`: `effort: z.string().trim().min(1).optional()`. |
| `PROJ/guides/execution-rules-and-policy.md` | The JSON block was titled "eight76 policy set payload" and wrapped the rules in `{ "project", "executionRules" }`. Retitled "Development policy body", dropped `"project"`, and added the real CLI form. | `cli/src/operator/policy.ts`: `eight76 policy set <project> --yes --execution-rules <json>` takes the array only. |
| `PROJ/guides/t3-multi-account-setup.md` | Replaced an invented JSON "routing policy" snippet with the real command, and said that `routing set` replaces the whole policy. | `cli/src/operator/routing.ts`: `eight76 routing set --yes [--harness-order] [--models-by-harness] [--profiles-by-role role=p,p]` ("Replace the routing policy"). |
| `PROJ/guides/local-development-and-web-app.md` | Added "use `pnpm install` when the pnpm store is not populated" next to `pnpm install --offline`. | `--offline` fails on a cold store; the legacy doc carried the same command with no caveat. |
| `PROJ/internals/issue-tracking-foundation.md` | Replaced a full `postgresql://postgres@127.0.0.1:55438/...` string with "port 55438, database `issues_foundation_test`". | A credential-shaped DSN does not belong in a page. It is a loopback test database, not a secret, but the shape invites copy-paste and scanners. |
| `PROJ/operations/vercel-deployment-runbook.md` | Reworded the `server.js` callout: removed "from this branch" and "pre-workspace-split path". | Branch and history wording is not steady-state docs. The facts are unchanged and still true: root `server.js` exports `./dist/server/index.js`, and `apps/api/tsup.config.ts` emits `apps/api/dist/{index,server}.js`. |
| `PROJ/operations/machines-and-fleet-runbook.md` | Replaced "replacing retired MCP `fleet_status`" with "a CLI-only command; there is no MCP tool for it" (change-note phrasing). Added the missing "Roll back and recovery" section (`eight76 fleet drain <machine> --off`). | Spec §3.4 runbook formula requires Roll back & Recovery. The fleet command is `route: 'cli'` in the operations catalog. |
| `PROJ/reference/ai-plans-and-subscriptions-api.md` | Added `projects/subscription-not-found` (404) to the errors list. | `apps/api/src/http/errors.ts` defines it and the subscription routes can return it. |

Everything else I checked (the `edition` catalog row for row, route and header names, enum members, limits, timers, CLI flags, state tables) matched the code. Details of what I verified are in the next section.

## What I verified against code (no change needed)

- **Editions map:** all 45 `EDITION_FEATURES` keys and gates match the page row for row, including the shared, cloud-only and community-only groups.
- **Cloud extension slots:** all 13 slots, `HOSTED_REDIRECT_SOURCES` (5 rows), the module-key pattern, the `ExtensionRouterHelpers` members, and the mount paths (`/v1/organizations/:organizationId/x/<module>`, `/portal/...`, `/internal/extension-jobs/:jobId`).
- **Server guidance:** 10 s Console fetch timeout, up to 8 preview models, default 6000-character budget, `MODEL_GUIDANCE_OVERFLOW`, `Cache-Control: private, max-age=5`.
- **Lifecycle:** runtime status transition table, `AGENT_SESSION_ACTIVE_MS`, `AGENT_SESSION_IDLE_MS`, `AGENT_PROCESS_STALE_MS`, `AGENT_PROCESS_LOST_MS` and the `agentSessionState` branches.
- **Daemon, fleet and heavy-queue constants:** heartbeat, outbox, kill grace, disk thresholds, cleanup cadence, default heavy costs, probe limits, `PENDING_MAX`, ledger fresh and stale thresholds, `COMMAND_POLL_MS`, `OOMScoreAdjust`.
- **Docs engine:** all 28 Markdoc tags, all 9 generators with their owner types and sets, `MAX_BULK_PAGE_IDS`, the 8-unit `docs.write` limit.
- **Reference pages:** plan kinds, statuses, price periods, key and currency patterns, Linear error codes, subscription ID prefix.
- **Decision tags:** every `{% decision %}` id and plan slug traces to a legacy doc that names it (D01 to D14 in agent-delegation, D1 and D5 in console guidance, D01, D02 and D13 in preferences). ADR-035 and ADR-026 are cited from the legacy editions and authorization docs.
- **Mechanical checks (all 47 pages):** front matter has `title`, `summary`, `layer`, `kind`, `sources`, `replaces`; the layer matches the directory; every `sources` path and every `{% source path %}` exists in one of the two repositories; no title or summary contains a raw path; no Guides or Reference `callout` or `steps` block contains a raw path (Next.js and Node.js are on the validator's known-names list); no secret patterns (`sk_live_`, `ghp_`, `AKIA`, private-key headers, long bearer tokens); every `secret=true` attribute has no default or a `<PLACEHOLDER>`.
- **Nothing internal-only or secret in reader text.** Env var names are listed without values; host paths such as `~/.876/...` are in Operations and Internals pages only; example hosts are placeholders (`api.876.example`).

## Findings I left alone and why

- **Gemini CLI still appears** in the harness coverage tables (guides/agent-sessions-and-mcp, internals/live-capture, daemon-install). The code still ships a `gemini` setup target (`cli/src/integration/setup.ts`), so code wins. If the product decision is to drop it, that is a code change first.
- **`PROJ/guides/connect-a-harness.md`** documents `eight76 connect` as shipped, with a callout that the server side is still rolling out. The code agrees: the CLI client discovers `/.well-known/oauth-authorization-server` and no server route exists in `apps/api` or `src/app` (I also searched `/root/projects/876`). See decision 1 below.
- **`kind` of `internals/projects-domain-entities.md`** is `architecture`, while the writer's report says `data-model`. Both are valid kinds; the page reads as an entity page. No change.

## Coverage gaps (formula sections, not facts)

These pages follow most of the §3 formula but omit a required section. I did not invent content for them, since each section needs operator knowledge the code does not state.

| Page | Missing formula section (spec §3.4 #13) |
| --- | --- |
| `PROJ/operations/cleanup-and-safe-stop-runbook.md` | `Health & Dependencies`, `Roll back & Recovery`, `Known failures` |
| `PROJ/operations/heavy-queue-and-operation-locks.md` | `Health & Dependencies`, `Roll back & Recovery` |
| `PROJ/operations/usage-preflight-and-buckets.md` | `Roll back & Recovery`, `Known failures` |
| `PROJ/operations/repo-shim-and-machine-guard.md` | `Health & Dependencies`, `Roll back & Recovery`, `Known failures` |
| `PROJ/operations/machines-and-fleet-runbook.md` | `Health & Dependencies` (telemetry and surface sections cover it under other headings) |
| `PROJ/operations/self-hosting-configuration.md` | None (config formula satisfied) |
| `PROJ/guides/projects-overview.md` | `overview` has no formula in §3; it reads as a feature page. No change. |

Inventory coverage gaps: none. The two `generated` PROJ files (`terminology.md`, `software-vocabulary.md`) are correctly not rewritten; the writer's note that no Phase 6 generator owns them still stands (decision 3 below).

## Validation

Method: a temporary script under `staging/` imported `validateMarkdoc` and `extractMarkdocLintSignals` from `sdk/src/docs-markdoc`, ran with `pnpm --filter @876/projects exec tsx`, and applied the DW-02 and DW-08 patterns from `docs.content-contracts.ts` to titles, summaries, and Guides/Reference reader prose and strict blocks. The script was run on all 47 pages after the last edit, then deleted (`_rv.mts` and a scratch file in `/tmp`). No processes of mine remain running.

Last run: `pages=47 pagesWithMarkdocErrors=0`. Remaining hits were false positives: `Node.js` and `Next.js` (known dotted names, exempt in the real lint), and `process.env.PROJECTS_INTEGRATION_TOKEN` inside a fenced code block in the Linear migration guide.

## Pages and facts needing a human decision

1. **`connect-a-harness` (quickstart) and `agent-connect-oauth`:** publish now with the rollout callout, or hold until the server OAuth endpoints exist. A quickstart whose first step cannot succeed against the default origin is a poor first page.
2. **Root `server.js` path (`vercel-deployment-runbook`):** the page documents the mismatch as a callout and a known-failures row. If `server.js` or the tsup output is fixed, remove both.
3. **Vocabulary pages:** no Phase 6 generator covers `terminology.md` and `software-vocabulary.md`; either add a collector or let the SDK reference carry them.
4. **`sdk/src/product/editions.test.ts` reads `docs/architecture/editions-feature-map.md`:** deleting the legacy file breaks that test. Update the test in the same change that deletes the doc.
5. **Operations runbook formula gaps** above: ask the writer (or an operator) for the missing sections before publishing, or accept the pages as reference-style runbooks.
6. **`noPlanDataTreatment` default** (`execution-rules-engine`): the page states the current behavior (plan data-treatment defaults evaluate as unknown). Decide whether to wire the plan source; if you do, update that table row.

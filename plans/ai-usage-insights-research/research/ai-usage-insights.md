# AI usage insights for 876 Projects

## What other tools report

| Tool | Insight | Audience | Source URL |
| --- | --- | --- | --- |
| Claude Code | Per-developer token usage and spend via `/usage`, team spend limits, context management, extended thinking and model selection impact on cost | Individual developers, engineering managers, org admins | https://code.claude.com/docs/en/costs |
| Claude Code | Team & Enterprise analytics: daily active users, active sessions, lines of code accepted, suggestion accept rate, GitHub-linked PRs and lines shipped, top contributor leaderboard, CSV export, and dedicated Code Review usage/spend dashboard | Engineering managers, org admins, executives | https://code.claude.com/docs/en/analytics |
| GitHub Copilot | Daily enterprise, organization, user, and repository usage metrics via REST API (active seats, engagement, code generation, completions, chat, agent features, PR impact) | Platform admins, engineering leaders, BI pipelines | https://docs.github.com/en/rest/copilot/copilot-usage-metrics |
| OpenRouter | Live public model leaderboard ranked by real-world token volume processed across the platform, with weekly period-over-period percentage change and model developer attribution | Developers, engineering leaders, researchers | https://openrouter.ai/rankings |
| Vercel AI Gateway | Real-time observability at team and project scopes: requests by model over time, Time to First Token (TTFT), input/output token counts, spend by model/provider/period, request logs, and spend budgets/alerts | Platform engineers, team leads, FinOps | https://vercel.com/docs/ai-gateway/observability-and-spend/observability |
| Helicone | Multi-call agent session analytics (grouping LLM calls and tool calls into workflows), unit economics per user/session/feature, edge and provider prompt caching visibility | AI engineers, product/FinOps teams | https://docs.helicone.ai/features/sessions |
| Helicone | Configurable threshold alerts for error rates (4XX/5XX), cost spikes, latency degradation, and total/prompt token limits routed to Slack or email | Platform ops, on-call engineers, FinOps | https://docs.helicone.ai/features/alerts |
| Langfuse | Quality scores (user feedback, model-based, human-in-the-loop) tracked over time across prompt versions, models, and users alongside cost, latency, and token volume; custom dashboards, Metrics API, and alerts | AI engineers, eval/QA teams, engineering managers | https://langfuse.com/docs/metrics/overview |
| LiteLLM | Multi-provider spend tracking across 100+ LLMs by key, user, team, org, and tag; provider-specific service-tier pricing; public model alias mapping; cost discrepancy debugging (aligning time ranges and token/cache categories); soft/hard budgets and anomaly alerts | Platform admins, FinOps, engineering leaders | https://docs.litellm.ai/docs/proxy/cost_tracking |
| Sourcegraph Cody | Managed analytics for Cody and Code Search: usage, engagement, performance, impact (completion acceptance rate, percentage of code written), hourly refresh, per-user/client/language breakdowns, and CSV/API export | Engineering leaders, platform admins | https://sourcegraph.com/docs/analytics |
| ccusage | Local CLI usage tracking for coding agents: daily and monthly token/cost summaries (input, output, cache-read, cache-write), per-model `--breakdown`, and 5-hour billing block tracking with live burn rate and limit projections (`blocks --live`) | Individual developers, power users | https://github.com/ccusage/ccusage |
| T3 Code | Multi-agent Usage panel (`Cost`, `Tokens`, `Limits`) across connected local coding agents, showing estimated API-equivalent costs, token/cache breakdowns, and pooled subscription quota limits | Individual developers, fleet operators | https://github.com/pingdotgg/t3code |
| Amp | Workspace pooled team credits and billing, linking external provider subscriptions or BYOK alongside team user controls, analytics, spend limits, and audit logs | Team admins, engineering managers | https://ampcode.com/docs |

### Pages attempted that could not be opened directly

- `https://openrouter.ai/activity` — client-rendered / authentication-gated shell returned no readable text; `https://openrouter.ai/docs/api-reference/analytics` and `https://openrouter.ai/docs/guides/overview/rankings` returned HTTP 404.
- `https://docs.github.com/en/enterprise-cloud@latest/copilot/managing-copilot/monitoring-copilot-activity/about-copilot-usage-metrics` — returned HTTP 404 (REST API reference at `https://docs.github.com/en/rest/copilot/copilot-usage-metrics` returned 200).
- `https://cursor.com/docs/account/teams/analytics` — redirected unexpectedly to `https://docs.grok.com/build/agents-window/account/teams/analytics`.
- `https://docs.windsurf.com/windsurf/accounts/analytics` — redirected to `https://docs.devin.ai/enterprise/security-access/personal-analytics`.
- `https://developers.openai.com/codex/pricing` — redirected to `https://learn.chatgpt.com/docs/pricing`.

## What 876 Projects can report today

876 Projects already stores a rich relational model spanning the AI catalogue (`ai-catalog.prisma`), execution delivery and usage (`delivery.prisma`), fleet quota telemetry (`delivery.prisma` + `runtime.prisma`), and structured code review (`review.prisma`). The following insights can be computed directly from existing tables and fields without schema changes:

- **Execution, token, and API-equivalent cost breakdown across catalogue dimensions (period totals already exist; time series can be derived):**
  - `projects_executions` (`canonical_model_key`, `model_key`, `raw_model_identifier`, `model_family`, `model_developer_org_key`, `model_provider_key`, `gateway_provider_key`, `harness_key`, `harness_org_key`, `controller_harness_key`, `route_key`, `reasoning_canonical`, `role`, `status`, `created_at`, `started_at`, `finished_at`)
  - Joined to `projects_execution_usage` (`input_tokens`, `cached_input_tokens`, `output_tokens`, `reasoning_tokens`, `cache_writes`, `cache_reads`, `request_count`, `duration_ms`, `reported_cost`, `calculated_cost`, `reported_currency`, `calculated_currency`, `pricing_id`) and `projects_usage_observations` (`observed_at`, `input_tokens`, `cached_input_tokens`, `cache_write_tokens`, `output_tokens`, `reasoning_tokens`, `reported_cost`, `quality`, `harness_key`, `model_key`, `project_id`)
  - Enriched by `projects_ai_models`, `projects_ai_model_families` (recursive parent tree), `projects_ai_organizations`, `projects_ai_providers`, `projects_ai_harnesses`, `projects_ai_routes`, and `projects_ai_model_route_pricing` (`input_per_million`, `output_per_million`, `cached_input_per_million`, `cache_write_per_million`, `reasoning_per_million`, `effective_from`, `effective_to`).
- **Issue, Goal, and Project AI cost and execution rollups:**
  - `projects_executions` (`run_id`, `assigned_issue_id`) → `projects_runs` (`issue_id`, `project_id`, `created_by_user_id`) → `projects_issues` (`id`, `identifier`, `goal_id`, `project_id`, `team_id`, `assignee_user_id`, `status`, `completed_at`) → `projects_goals` (`id`), joined to `projects_execution_usage` and `projects_usage_observations`.
- **API-equivalent cost versus subscription plan price (account and org level):**
  - `projects_accounts` (`id`, `account_ref`, `provider_key`, `kind`, `plan_id`, `plan_label`, `status`, `owner_user_id`) → `projects_subscriptions` (`price_amount`, `currency`, `period`, `started_at`, `renews_at`, `cancelled_at`) and `projects_subscription_history` (historical price/plan changes) → `projects_ai_plans` (`prices`, `buckets`, `kind`, `status`, `provider_key`, `model_developer_key`)
  - Joined to executions via `projects_execution_runtime_bindings` (`account_ref`, `account`, `machine_id`) → `projects_execution_usage` (`calculated_cost`, `reported_cost`).
- **Usage by account and machine over time:**
  - `projects_execution_runtime_bindings` (`execution_id`, `account_ref`, `machine_id`, `harness`, `model`, `reasoning_effort`, `runtime_status`) joined to `projects_accounts`, `projects_machines` (`id`, `label`, `role`, `owner_user_id`), `projects_executions` (`created_at`, `started_at`, `finished_at`), and `projects_execution_usage`.
- **Quota burn rate, saturation frequency, and exhaustion forecast per account window:**
  - `projects_agent_limit_snapshots` (`account_ref`, `harness_key`, `bucket`, `window_kind`, `window_minutes`, `scope`, `scope_model`, `used`, `limit`, `used_percent`, `state`, `resets_at`, `observed_at`, `confidence`, `unreadable_reason`)
  - `projects_agent_limit_readings` (change-only history: `account_ref`, `harness_key`, `bucket`, `window_kind`, `scope_model`, `state`, `used_percent`, `resets_at`, `observed_at`)
  - `projects_agent_limit_hourly` (12-month hourly rollups: `hour_start`, `min_percent`, `max_percent`, `last_percent`, `last_state`, `readings`).
- **Idle subscriptions and unused accounts:**
  - `projects_subscriptions` (`cancelled_at IS NULL`, `price_amount > 0`) + `projects_accounts` (`status = 'active'`) left-joined against `projects_execution_runtime_bindings` (recent executions), `projects_agent_limit_readings` (any `used_percent` movement), and `projects_account_instances` (`last_seen_at`).
- **Model success rate by review outcome, findings, rework, verification, and failed runs:**
  - `projects_executions` (`canonical_model_key`, `model_family`, `harness_key`, `status`, `exit_code`, `termination_reason`, `accepted`, `report_result`, `continuation_of_execution_id`, `brief_id`)
  - `projects_execution_reviews` (`verdict`, `escaped`, `provenance`)
  - `projects_review_findings` (`category`, `severity`, `status`, `cause`, `attribution`, `escaped`)
  - `projects_finding_remediations` (`outcome`, `correction_task_id`, `execution_id`)
  - `projects_verifications` (`status`, `test_count`, `failure_count`, `duration_ms`, `kind`, `level`)
  - `projects_execution_reports` (`status`, `result`, `sequence`).
- **Reasoning effort level versus outcome and cost:**
  - `projects_executions` (`reasoning_canonical`, `reasoning_effort`, `raw_reasoning_effort`, `canonical_model_key`, `status`, `accepted`, `started_at`, `finished_at`) + `projects_execution_launch_provenance` (`requested_effort`, `resolved_effort`, `requested_model`, `resolved_model`) joined to `projects_execution_usage` (`reasoning_tokens`, `output_tokens`, `calculated_cost`), `projects_execution_reviews` (`verdict`), and `projects_verifications` (`status`).
- **Prompt cache hit rate and token composition:**
  - `projects_execution_usage` (`input_tokens`, `cached_input_tokens`, `cache_writes`, `cache_reads`, `output_tokens`, `reasoning_tokens`) and `projects_usage_observations` (`input_tokens`, `cached_input_tokens`, `cache_write_tokens`, `output_tokens`, `reasoning_tokens`), paired with `projects_ai_model_route_pricing` (`input_per_million`, `cached_input_per_million`, `cache_write_per_million`) to compute hit rate and dollar savings.
- **Unpriced executions and unresolved model observations:**
  - `projects_execution_usage` (`reported_cost`, `calculated_cost`, `pricing_id`) and `projects_ai_model_observations` (`raw_model_identifier`, `normalized_identifier`, `occurrence_count`, `resolution_status`, `harness_key`, `route_key`).
- **Retry and runaway execution tracking:**
  - `projects_executions` (`brief_id`, `run_id`, `status` including `quota-exhausted`, `failed`, `killed`, `continuation_of_execution_id`) joined to `projects_execution_usage` and `projects_issues` (extending existing `buildAiRetryQuery`).
- **Developer and team usage attribution (for tracked runs):**
  - `projects_runs` (`created_by_user_id`), `projects_issues` (`assignee_user_id`, `team_id`), `projects_accounts` (`owner_user_id`), and `projects_machines` (`owner_user_id`).

## Data 876 Projects lacks

| Missing data / field | Which insights need it | Where it could come from |
| --- | --- | --- |
| Account reference (`account_ref` / `account_id`) on `UsageObservation` and `Execution` directly (currently only on `ExecutionRuntimeBinding`, which may be absent for unlinked/observed CLI runs or historical executions) | Usage by account over time, API-equivalent cost vs. plan price, plan fit, idle subscription accuracy | Populate `account_ref` (and `machine_id`) during `UsageObservation` ingestion from the fleet daemon / harness usage collector, and backfill from `ExecutionRuntimeBinding`. |
| Unlinked / interactive session usage attribution (observed processes in `eight76 fleet status` have `executionId: null` and `runId: null`) | Complete account utilization, idle subscription detection, developer adoption, plan fit | Ingest local harness usage logs (similar to `ccusage` / T3 Code readers) as account-level `UsageObservation` rows even when no 876 `Execution` exists, tagged with `account_ref`, `machine_id`, and `owner_user_id`. |
| Alert rule configuration and delivery history tables (e.g., `AiUsageAlertRule`, `AiUsageAlertEvent` with metric, scope, threshold, channel, cooldown, acknowledged state) | Quota exhaustion alerts, budget overrun alerts, failure-rate spike alerts, runaway loop alerts | New schema models in `delivery.prisma` (or notifications module) evaluated by a periodic worker over `AgentLimitSnapshot`, `ExecutionUsage`, and `Execution`. |
| Budget limits per Project, Goal, Team, or Account (dollar cap, token cap, period, soft/hard threshold) | Spend budget tracking and budget threshold alerts | New `AiBudget` model or fields on `Project` / `Account` / `Team`, modeled after LiteLLM and Vercel AI Gateway budgets. |
| Provider quota dollar-equivalent or numeric capacity for percentage-only subscription buckets (`AgentLimitSnapshot.used` / `limit` are often `100` / `percent` with no underlying token or dollar ceiling) | Exact plan fit sizing across tiers and accurate cost-per-quota-unit comparison | Estimate empirically per `(planId, bucket, windowKind)` by correlating `UsageObservation` API-equivalent spend during windows where `AgentLimitReading` moved from 0% to 100%, or store published plan allowances on `AiPlan.buckets`. |
| Per-request latency (TTFT, p50/p95 request duration) and HTTP/provider error codes (429, 5xx) on `ExecutionUsage` or `UsageObservation` (currently only whole-execution `durationMs` and `terminationReason` exist) | Provider/route latency observability, provider outage detection, SLA alerts | Emit turn-level latency and error status codes from harness runtime adapters / trace ingestion into `UsageObservation.metadata` or dedicated columns. |
| Cross-tenant opt-in anonymized aggregation table (e.g., daily platform model usage rollup without tenant identifiers) | Platform-wide model usage leaderboard across organizations | Nightly aggregation job writing anonymized `(day, canonical_model_key, harness_key, executions, total_tokens, acceptance_rate)` rows for tenants that opt in, plus an org-scoped view for single-tenant deployments. |
| Developer/actor identity on `Execution` when a human triggers an execution inside a shared Run (`Run.created_by_user_id` only records who created the Run, not who launched each delegated or manual Execution) | Accurate per-developer usage and adoption metrics | Record `initiated_by_user_id` on `Execution` or `ExecutionLaunchProvenance` from the calling session/user context. |
| FX exchange rates or normalized reporting currency on `Subscription` and `ExecutionUsage` (currently multi-currency sums return `NULL` / `unknown` in `reports.ai-repository.ts`) | Cross-provider spend rollups and plan-price vs. API-cost comparisons when subscriptions are billed in non-USD currencies | Store a normalized USD (or org base currency) equivalent at ingestion time, or maintain a lightweight daily FX rate table. |

## Proposed Issues

### Issue and Goal AI cost attribution rollup
- Type: Enhancement
- Problem or use case: Engineering leads and project owners can see AI spend by project and model on `/reports/ai-delivery`, but cannot answer how much AI compute an individual Issue or Goal cost to deliver.
- Proposed capability: Roll up token counts, execution counts, and API-equivalent/reported cost from `Execution` and `ExecutionUsage` (plus `UsageObservation`) to every `Issue` (`Run.issueId`, `Execution.assignedIssueId`) and up to its parent `Goal` (`Issue.goalId`) and `Project`. Expose the rollup on Issue detail, Goal detail, and a ranked cost-by-Issue/Goal table in AI delivery reports, including cost per completed Issue.
- Data: Existing `projects_executions`, `projects_execution_usage`, `projects_usage_observations`, `projects_runs`, `projects_issues` (`goal_id`, `project_id`, `status`), `projects_goals`.
- Seen in: Langfuse (cost by session/trace/feature: https://langfuse.com/docs/metrics/overview), Helicone (unit economics per session/feature: https://docs.helicone.ai/features/sessions), LiteLLM (spend by tag/project: https://docs.litellm.ai/docs/proxy/cost_tracking).
- Priority suggestion: high — directly answers the most common delivery economics question ("what did this Issue or Goal cost?") using data already in Postgres.

### API-equivalent cost versus subscription plan price by work scope
- Type: Feature
- Problem or use case: Most coding-agent traffic runs on flat-rate subscriptions (Pro, Max, Team, Enterprise), not pay-as-you-go APIs. Showing only API-equivalent cost hides whether the organization is getting more or less value than its monthly subscription spend.
- Proposed capability: Compare total API-equivalent value consumed (`ExecutionUsage.calculatedCost`) against active subscription cost (`Subscription.priceAmount` prorated over the selected period) at the organization, provider, and account levels, and allocate proportional subscription cost down to Projects, Goals, and Issues alongside API-equivalent value ("plan value used" and effective multiplier/savings).
- Data: Existing `projects_accounts`, `projects_subscriptions`, `projects_subscription_history`, `projects_ai_plans`, `projects_execution_runtime_bindings` (`account_ref`), `projects_execution_usage` (`calculated_cost`, `reported_cost`); needs `account_ref` on `UsageObservation` and FX normalization for non-USD subscriptions.
- Seen in: T3 Code (API-equivalent estimates against subscription plans: https://github.com/pingdotgg/t3code), ccusage (estimated USD cost on flat-rate coding plans: https://github.com/ccusage/ccusage), Claude Code (cost tracking vs. subscription tiers: https://code.claude.com/docs/en/costs).
- Priority suggestion: high — core differentiator for 876 Projects since it already models both `AiPlan`/`Subscription` and `AiModelRoutePricing`.

### AI usage time series by model, family, developer, provider and harness
- Type: Enhancement
- Problem or use case: The current AI delivery report aggregates catalogue dimensions into a single flat table for the selected period and only plots one unsegmented daily total chart, making it impossible to see model migrations, family adoption curves, or harness shifts over time.
- Proposed capability: Add stacked daily/weekly time-series charts and API endpoints for executions, tokens, and API-equivalent cost sliced by `model`, `model-family`, `model-developer`, `model-provider`, `gateway-provider`, `harness`, and `route`, with period-over-period delta indicators.
- Data: Existing `projects_executions`, `projects_execution_usage`, `projects_usage_observations` (`observed_at`), and catalogue tables (`projects_ai_models`, `projects_ai_model_families`, `projects_ai_organizations`, `projects_ai_providers`, `projects_ai_harnesses`, `projects_ai_routes`).
- Seen in: Vercel AI Gateway (requests and spend by model over time: https://vercel.com/docs/ai-gateway/observability-and-spend/observability), OpenRouter (model trends over time: https://openrouter.ai/rankings), Langfuse (metrics over time by model/provider: https://langfuse.com/docs/metrics/overview).
- Priority suggestion: high — low implementation risk because all dimensions already exist in `reports.ai-repository.ts`.

### AI usage breakdown by account and machine
- Type: Feature
- Problem or use case: Fleet operators running multiple provider accounts across multiple worker machines (`hz-main`, `foxy-boxy`, developer laptops) cannot see which accounts or machines are carrying the workload, where spend concentrates, or how load balances over time.
- Proposed capability: Add account and machine breakdown dimensions (both summary tables and time-series charts) showing executions, tokens, API-equivalent cost, active runtime hours, and failure rates per `Account` and per `Machine`.
- Data: Existing `projects_execution_runtime_bindings` (`account_ref`, `machine_id`), `projects_accounts`, `projects_machines`, `projects_executions`, `projects_execution_usage`; improved accuracy once `UsageObservation` also records `account_ref` and `machine_id`.
- Seen in: LiteLLM (spend by virtual key/account: https://docs.litellm.ai/docs/proxy/cost_tracking), Amp (workspace account/credit tracking: https://ampcode.com/docs), T3 Code (multi-provider account usage panel: https://github.com/pingdotgg/t3code).
- Priority suggestion: high — essential for multi-account, multi-machine fleet operations already central to 876 Projects.

### Account quota burn rate and exhaustion forecast
- Type: Feature
- Problem or use case: The fleet usage page shows current `usedPercent` and raw change history, but operators and orchestrators must mentally estimate whether an account's 5-hour or weekly window will hit 100% before `resetsAt`.
- Proposed capability: Compute rolling burn rate (percentage points per hour and tokens per hour) per account and quota window (`five_hour`, `daily`, `weekly`, `monthly`), project estimated time to 100% exhaustion, and display a clear status ("safe until reset" vs. "projected to exhaust in Xh Ym before reset") on `/fleet/usage` and in `eight76 fleet status --json`.
- Data: Existing `projects_agent_limit_snapshots` (`used_percent`, `resets_at`, `window_kind`, `window_minutes`, `observed_at`) and `projects_agent_limit_readings` (timestamped `used_percent` deltas).
- Seen in: ccusage (5-hour billing blocks with live burn rate and limit projection: https://github.com/ccusage/ccusage), T3 Code (pooled limits panel: https://github.com/pingdotgg/t3code).
- Priority suggestion: high — prevents mid-run worker stalls and helps orchestrators route work before accounts exhaust.

### Subscription plan fit recommendations
- Type: Feature
- Problem or use case: Organizations often overpay for top-tier plans that barely reach 20% of weekly quota, or starve delivery on lower tiers that exhaust every 5-hour window and stall workers.
- Proposed capability: Analyze each subscribed account over the last 30 days using quota saturation (time spent exhausted, peak weekly/daily `usedPercent` from `AgentLimitReadingHourly`, and `quota-exhausted` execution count) alongside API-equivalent value consumed vs. `Subscription.priceAmount`. Compare against sibling `AiPlan` tiers for the same provider and surface an actionable recommendation: right-sized, candidate to downgrade, or candidate to upgrade/add seat.
- Data: Existing `projects_accounts`, `projects_subscriptions`, `projects_ai_plans` (`prices`, `buckets`), `projects_agent_limit_readings`, `projects_agent_limit_hourly`, `projects_execution_runtime_bindings`, `projects_execution_usage`; enhanced by empirical per-plan capacity estimation and unlinked session usage ingestion.
- Seen in: Claude Code (plan tier cost guidance: https://code.claude.com/docs/en/costs), ccusage (billing block utilization vs. plan: https://github.com/ccusage/ccusage).
- Priority suggestion: medium — high FinOps value once at least 2–4 weeks of `AgentLimitReadingHourly` and `Subscription` data accumulate.

### Idle subscription and unused account detection
- Type: Feature
- Problem or use case: Paid AI coding subscriptions silently renew every month even when an account's credentials expired, a developer switched tools, or a machine was retired.
- Proposed capability: Flag active paid `Subscription` accounts with zero executions, zero usage observations, no quota window movement, or stale `AccountInstance.lastSeenAt` over a configurable inactivity window (default 14 or 30 days), showing monthly recurring spend at risk and next renewal date (`renewsAt`).
- Data: Existing `projects_subscriptions` (`price_amount`, `period`, `renews_at`, `cancelled_at`), `projects_accounts` (`status`, `kind`), `projects_account_instances` (`last_seen_at`), `projects_execution_runtime_bindings`, `projects_agent_limit_readings`; improved by ingesting unlinked local usage so interactive-only users are not falsely flagged as idle.
- Seen in: GitHub Copilot (active vs. assigned seats tracking: https://docs.github.com/en/rest/copilot/copilot-usage-metrics), Sourcegraph Cody (active user adoption: https://sourcegraph.com/docs/analytics).
- Priority suggestion: medium — quick win for cutting wasted recurring subscription spend, with a clear caveat until unlinked interactive usage is also ingested.

### Model success rate by review outcome and rework
- Type: Feature
- Problem or use case: Token count and completion status alone do not tell teams which models actually ship clean code; a cheaper model that fails review or triggers two rework cycles can cost more than a stronger model that passes on the first try.
- Proposed capability: Report model, model family, and harness quality metrics by joining executions with `ExecutionReview` verdicts, `ReviewFinding` counts (by severity, category, and `escaped` flag), `FindingRemediation` rework cycles, `Verification` pass rates, `Execution.accepted`, and failed/killed run rates. Surface a "first-pass acceptance rate" and "rework rate" per model.
- Data: Existing `projects_executions`, `projects_execution_reviews` (`verdict`, `escaped`), `projects_review_findings` (`severity`, `category`, `status`, `escaped`), `projects_finding_remediations` (`outcome`), `projects_verifications` (`status`, `failure_count`).
- Seen in: Langfuse (quality scores across models and prompt versions: https://langfuse.com/docs/metrics/overview), Claude Code (suggestion accept rate and Code Review analytics: https://code.claude.com/docs/en/analytics), Sourcegraph Cody (completion acceptance rate: https://sourcegraph.com/docs/analytics).
- Priority suggestion: high — uniquely powerful in 876 Projects because structured reviews, findings, and verifications are first-class records tied directly to `Execution`.

### Reasoning effort level versus delivery outcome and cost
- Type: Feature
- Problem or use case: Models expose multiple reasoning effort levels (`low`, `medium`, `high`, `xhigh`), which drastically affect token burn, latency, and quota consumption, yet teams have no evidence on when higher effort improves review outcomes versus wasting quota.
- Proposed capability: Add a comparison matrix and chart grouping by `(canonical_model_key, reasoning_canonical)` (falling back to `ExecutionLaunchProvenance.requestedEffort`) showing acceptance rate, review finding severity, verification pass rate, retry rate, median duration, reasoning token share, and average API-equivalent cost per execution.
- Data: Existing `projects_executions` (`canonical_model_key`, `reasoning_canonical`, `reasoning_effort`, `status`, `accepted`, `started_at`, `finished_at`), `projects_execution_launch_provenance` (`requested_effort`, `resolved_effort`), `projects_execution_usage` (`reasoning_tokens`, `output_tokens`, `calculated_cost`), `projects_execution_reviews`, `projects_verifications`.
- Seen in: Claude Code (extended thinking settings impact on cost: https://code.claude.com/docs/en/costs), Langfuse (comparing cost/latency/quality across model configurations: https://langfuse.com/docs/metrics/overview).
- Priority suggestion: medium — directly informs delegation policies (e.g., choosing medium vs. high effort per task type) using data already recorded.

### Prompt cache hit rate and token efficiency breakdown
- Type: Enhancement
- Problem or use case: Long coding sessions are dominated by repeated context tokens; a drop in prompt cache hit rate can multiply API-equivalent cost and quota burn by 5–10x without increasing output.
- Proposed capability: Compute and display prompt cache hit rate (`cached_input_tokens / (input_tokens + cached_input_tokens)`), cache write ratio, output-to-input ratio, reasoning token share, and estimated dollar savings from caching (using `input_per_million` vs. `cached_input_per_million` in `AiModelRoutePricing`), sliceable by model, harness, project, and over time.
- Data: Existing `projects_execution_usage` (`input_tokens`, `cached_input_tokens`, `cache_writes`, `cache_reads`, `output_tokens`, `reasoning_tokens`), `projects_usage_observations` (`cache_write_tokens`), and `projects_ai_model_route_pricing` (`input_per_million`, `cached_input_per_million`, `cache_write_per_million`).
- Seen in: ccusage (input, output, cache-read, cache-creation token breakdown: https://github.com/ccusage/ccusage), Helicone (provider prompt caching visibility: https://docs.helicone.ai/features/sessions), LiteLLM (token and cache category cost breakdown: https://docs.litellm.ai/docs/proxy/cost_tracking).
- Priority suggestion: medium — all required token and pricing columns already exist; surfacing cache efficiency immediately highlights misconfigured harnesses or prompt churn.

### Platform model usage leaderboard
- Type: Feature
- Problem or use case: Teams want a single ranked view of which models, families, and harnesses are actually being used most across their workspace (and, where opted in, across the broader 876 Projects platform) along with momentum trends.
- Proposed capability: Build a ranked leaderboard page under `/runs/ai-catalog` (and `/reports/ai-delivery`) ranking models and families by executions, total tokens processed, API-equivalent spend, and first-pass acceptance rate, with week-over-week percentage change arrows. Support an organization-scoped leaderboard immediately and an optional anonymized cross-tenant platform rollup later.
- Data: Existing `projects_executions`, `projects_execution_usage`, `projects_ai_models`, `projects_ai_model_families`, `projects_ai_organizations` (org-scoped immediately); needs a new opt-in anonymized daily rollup table for cross-tenant platform rankings.
- Seen in: OpenRouter (live model rankings by token volume and weekly % change: https://openrouter.ai/rankings), Claude Code (team usage leaderboard: https://code.claude.com/docs/en/analytics).
- Priority suggestion: medium — high visibility and low effort for the org-scoped view; cross-tenant aggregation can follow as a separate opt-in step.

### Usage, spend and quota threshold alerts
- Type: Feature
- Problem or use case: Teams currently discover exhausted accounts, spend spikes, or failing models only after inspecting dashboards or noticing stalled workers.
- Proposed capability: Allow admins and fleet operators to configure threshold alerts evaluated continuously over quota, spend, and execution health: account quota crossing warning levels (e.g., 80% / 95% or projected exhaustion before reset), project/org spend crossing soft or hard budget thresholds (50% / 75% / 100%), sudden execution failure-rate spikes, and runaway token loops. Deliver alerts in-app and via webhook/Slack/email with cooldowns.
- Data: Needs new alert rule/event tables (`AiUsageAlertRule`, `AiUsageAlertEvent`) and optional budget caps (`AiBudget`), reading from existing `projects_agent_limit_snapshots`, `projects_agent_limit_readings`, `projects_execution_usage`, `projects_usage_observations`, and `projects_executions`.
- Seen in: Helicone (error rate, cost, latency, and token alerts via Slack/email: https://docs.helicone.ai/features/alerts), Vercel AI Gateway (50%/75%/100% budget spend alerts: https://vercel.com/docs/ai-gateway/observability-and-spend/observability), LiteLLM (soft budgets, spend spike and failure alerts: https://docs.litellm.ai/docs/proxy/cost_tracking), Langfuse (metric threshold alerts: https://langfuse.com/docs/metrics/overview).
- Priority suggestion: high — turns passive dashboards into proactive fleet protection and cost control.

### Cost discrepancy and unpriced execution audit
- Type: Enhancement
- Problem or use case: Cost dashboards become untrustworthy when executions have missing pricing (`unpricedExecutions`), unresolved model identifiers (`AiModelObservation`), or wide divergence between provider-reported cost and catalogue-calculated cost.
- Proposed capability: Add a data-quality and reconciliation panel inside AI delivery reports (linked to `/runs/ai-catalog/review`) showing the share of priced vs. unpriced executions, top unresolved `AiModelObservation` keys by execution count, and a side-by-side audit of `reportedCost` vs. `calculatedCost` discrepancies by model, route, and harness.
- Data: Existing `projects_execution_usage` (`reported_cost`, `calculated_cost`, `pricing_id`, `reported_currency`, `calculated_currency`), `projects_ai_model_observations` (`raw_model_identifier`, `occurrence_count`, `resolution_status`), `projects_ai_model_route_pricing`.
- Seen in: LiteLLM (cost discrepancy debugging workflow across token/cache categories and model cost map: https://docs.litellm.ai/docs/proxy/cost_tracking).
- Priority suggestion: low — important for trust in financial numbers, but best prioritized right after core cost and plan-value views ship.

### Runaway execution and retry cost detection
- Type: Feature
- Problem or use case: The existing retry report counts repeated attempts per Issue, but does not quantify how much token volume, quota, or API-equivalent cost is wasted on failed, killed, or quota-exhausted retries that never produce an accepted report.
- Proposed capability: Extend retry analytics to compute "wasted spend" and "wasted tokens" per Issue, Brief, Run, model, and harness from non-accepted, failed, killed, and `quota-exhausted` executions, and highlight top runaway Briefs/Issues where retry loops consume disproportionate resources.
- Data: Existing `projects_executions` (`brief_id`, `run_id`, `status`, `accepted`, `continuation_of_execution_id`), `projects_execution_usage` (`input_tokens`, `output_tokens`, `calculated_cost`, `reported_cost`), `projects_issues`.
- Seen in: OpenRouter (Trends view highlighting runaway agents by movement: https://openrouter.ai/rankings), LiteLLM (hanging/failed call and spend spike monitoring: https://docs.litellm.ai/docs/proxy/cost_tracking).
- Priority suggestion: medium — directly extends `buildAiRetryQuery` with cost and token impact so teams can spot expensive failure loops.

### AI usage breakdown by developer and team
- Type: Feature
- Problem or use case: Engineering managers need to understand AI adoption, active developers, and usage distribution across teams, not just across repositories or models.
- Proposed capability: Add developer and team usage views showing active developers (DAU/WAU/MAU), executions, tokens, API-equivalent cost, and accepted runs grouped by person and team, with CSV export for leadership reporting.
- Data: Existing `projects_runs` (`created_by_user_id`), `projects_issues` (`assignee_user_id`, `team_id`), `projects_accounts` (`owner_user_id`), `projects_executions`, `projects_execution_usage`; improved by adding `initiated_by_user_id` on `Execution` / `ExecutionLaunchProvenance` and ingesting unlinked local sessions.
- Seen in: Claude Code (DAU, per-developer breakdown, CSV export: https://code.claude.com/docs/en/analytics), GitHub Copilot (user and team usage reports: https://docs.github.com/en/rest/copilot/copilot-usage-metrics), Sourcegraph Cody (per-user analytics and CSV export: https://sourcegraph.com/docs/analytics).
- Priority suggestion: medium — standard expectation for team/enterprise engineering analytics and pairs naturally with existing 876 Projects Teams and Issues.

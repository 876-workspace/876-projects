# Survey AI usage insights and propose what 876 Projects should add

Issue: PROJ-705 · Plan: AI usage insights research, Phase 1 · Worker: Gemini Neon medium

## Objective

Write `plans/ai-usage-insights-research/research/ai-usage-insights.md`: what insights and reports about AI models, plans, providers, coding tools and accounts other products offer, which of them 876 Projects can offer from its data, and one proposed Issue per insight. Research only; change no code and create no records.

## Where you work

Read-only in `/root/projects/876-projects` (branch `fix/ai-catalogue-current-data` is checked out and other workers are editing `sdk/src/ai-catalog` and `sdk/src/shared/ai-branding`; do not touch them). Write only the research file. Never run git commands that change the tree.

## What 876 Projects already holds (read these first)

- Catalogue schema: `apps/api/prisma/schema/ai-catalog.prisma` (AiOrganization, AiProvider, AiModelFamily, AiModel, AiHarness, AiRoute, AiHarnessModel, AiModelObservation, AiModelRoutePricing).
- Execution and plan data: `apps/api/prisma/schema/delivery.prisma` (`Execution` line 520, `ExecutionUsage` 829, `AiPlan` 952, `ExecutionReport` 1208, plus `ExecutionReview` in `review.prisma`).
- Existing reports: `apps/api/src/modules/reports/` (`reports.ai-repository.ts`), pages under `src/app/(app)/reports/` (`ai-delivery`, `runs`) and `src/app/(app)/runs/ai-catalog/`.
- Fleet and quota: `src/app/(app)/fleet/` (`usage`, `queue`) and `eight76 fleet status --json` output shape (accounts with windows, history, plan label, machines, installs).

## Survey

Read the public docs or product pages of at least eight of these, and cite each URL you read: T3 Code (usage panel), Cursor (usage and team analytics), GitHub Copilot (metrics API and usage dashboard), Claude Code (`/usage`, analytics, Console usage), Codex (usage), OpenRouter (activity and model rankings), Vercel AI Gateway (observability and spend), Helicone, Langfuse, LiteLLM (spend tracking), ccusage, Amp, Factory, Sourcegraph Cody analytics, Windsurf analytics. Prefer the vendor's own pages; list pages you could not open.

## Output shape

```markdown
# AI usage insights for 876 Projects

## What other tools report
| Tool | Insight | Audience | Source URL |

## What 876 Projects can report today
(insight → tables and fields it reads)

## Data 876 Projects lacks
(missing field → which insights need it → where it could come from)

## Proposed Issues
### <Title in sentence case naming the capability>
- Type: Feature or Enhancement
- Problem or use case: ...
- Proposed capability: ...
- Data: existing tables, or the new data needed
- Seen in: tools, with URLs
- Priority suggestion: high, medium or low, with one line why
```

Cover at least: cost per Issue, Goal and Project at API prices against plan price (plan value used); usage by model, family, developer, provider, harness, account and machine over time; quota burn rate and forecast to exhaustion per account; plan fit (is an account on too big or too small a plan); model success rate by review outcome, rework and failed runs; effort level against outcome; tokens and cache hit rates; idle subscriptions; leaderboards of models used across the platform; alerts. One Issue per insight, never grouped. Titles follow `/root/projects/876/.agents/rules/projects/titles.md`: name the capability, no prefixes, no model or tool names unless the insight is about that tool.

## Do not

- Do not create Issues or other records in 876 Projects; the orchestrator files them.
- Do not change code or any file outside `plans/ai-usage-insights-research/research/`.
- Do not quote prices or features you did not read.

## Done when

The research file exists in the shape above with at least 12 proposed Issues, and your report lists the pages read and any you could not open.

# Vercel usage monitoring

## Goal
876 Projects shows the Vercel account plan and the Vercel AI Gateway token pass beside the other worker accounts, and treats the gateway account as out when its daily limit or pass is spent.

## Context
- The `deepseek` account (`/root/.876/accounts.json`, instance `codex-deepseek`, Codex home `/root/.codex-deepseek`) runs Codex through the Vercel AI Gateway with `AI_GATEWAY_API_KEY` (`/root/.config/876-keys/vercel-ai-gateway.env`).
- `GET https://ai-gateway.vercel.sh/v1/credits` returns `balance`, `total_used` and `token_pass { granted, remaining, resets_at, window { limit, used, resets_at } }`. Amounts are decimal strings in USD. `/usr/local/bin/gateway-usage` reads it today, outside Projects.
- The daemon reads account usage in `cli/src/daemon/usage-collector.ts`. API-key readers live in `cli/src/daemon/usage-readers.ts`; `readOpenRouterUsage` and `readOptionalAccountUsage` are the pattern to follow.
- Token Pass since 2026-12-18: $5/month gives up to $100 monthly open-weight usage, capped at 20% of the allowance per 5-hour window; Plus at $20/month gives up to $200 with no 5-hour cap. Pass-scoped keys return 429 when the 5-hour window is spent and 403 when the monthly allowance is spent. Older passes (the current key: $1 window resetting daily, $5 granted) still exist. The Vercel account plan name is out of scope (owner, 2026-12-19).
- The AI catalog seed (`sdk/src/ai-catalog/seed/*`) is held by PROJ-989 on another orchestrator's branch. This plan does not touch it.

## Phases

| Phase | Title | Brief | Worker |
|---|---|---|---|
| 1 | Gateway token pass reader | briefs/01-gateway-reader.md | Codex DeepSeek flash |
| 3 | Gateway usage in fleet views and launch advice | briefs/03-fleet-views.md | Codex DeepSeek flash |
| 4 | Documentation | briefs/04-docs.md | Codex DeepSeek flash |

One worker runs all four phases in order in one worktree, branch `feat/vercel-usage-monitoring`. The orchestrator reviews each phase's diff and commits per phase.

## Decisions
- decisions/01-usage-source-field.md
- decisions/02-no-catalog-seed.md

## Out of scope
- Vercel hosting usage (bandwidth, function time) and billing invoices.
- Changing which models the gateway routes to.

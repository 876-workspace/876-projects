# Phase 8: AI usage foundation (index)

Wave 3. Depends on Phase 01 (preferences) and Phase 09 (attribution, same daemon exit path). Design: `plan.md` §10, D11.

## Goal

876 records token usage per agent Execution from the harness's own session history, deduplicated by source event, with estimated cost from catalog pricing and subscription limit readings. Agents and people can query totals. Budgets warn the orchestrators. All figures are labelled estimates, and personal account details stay private.

## Decisions that apply

- **D11**:
  - "New `UsageObservation`, unique by `(tenantId, source, sourceEventId)` … `quality: reported | derived | estimated | unavailable`."
  - "`ExecutionUsage` becomes the per-execution rollup … `calculatedCost` comes from catalog pricing and never replaces `reportedCost`."
  - "Each Execution counts only its own observations."
  - "New `AgentLimitSnapshot` … Account identifiers are hashed. … `usage.tracking` gates reads."
- **Verified harness formats (2026-11-09, this host):**
  - **Codex** rollout JSONL: `{ type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage, last_token_usage: { input_tokens, cached_input_tokens, cache_write_input_tokens, output_tokens, reasoning_output_tokens, total_tokens }, model_context_window }, rate_limits: { limit_id, primary: { used_percent, window_minutes, resets_at }, secondary: {…}, plan_type } } }`.
  - **Claude Code** session JSONL (`~/.claude*/projects/<dir>/<session>.jsonl`): lines with `requestId`, `sessionId`, `isSidechain`, `message: { id, model, usage: { input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens, service_tier, speed } }`, plus a top-level `quotaLimits`.

## Child briefs (all detail lives in them)

| Brief | File                              | What                                                                                | Worker                         |
| ----- | --------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------ |
| 08a   | `08a-usage-ledger-api.md`         | `UsageObservation`, `AgentLimitSnapshot`, ingest endpoints, rollup, pricing          | **Sonnet** (dedupe and money math) |
| 08b   | `08b-daemon-usage-readers.md`     | Daemon readers for Codex and Claude Code; posting observations and limits; tracking gate | Gemini                     |
| 08c   | `08c-usage-summary-and-budgets.md` | Summary API, MCP `usage_summary`, budget warnings                                  | Gemini                         |

Order: 08a → 08b → 08c.

## Done when (phase)

1. A fake Codex rollout and a fake Claude session posted twice produce one set of observations and correct per-execution rollups with `calculatedCost` from a seeded price.
2. `usage_summary` groups by model.
3. A budget threshold crossing produces exactly one `usage.budget-warning` notice.

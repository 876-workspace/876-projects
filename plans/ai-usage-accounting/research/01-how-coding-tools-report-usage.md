# How coding tools report token usage

## Objective

Find the most accurate source of token counts and cost for each coding tool, and open source work that this plan can use.

## Questions

1. Where does each tool record its usage, and what does each count include?
2. Which figure do the vendors themselves call reliable?
3. What have existing usage tools learned, and under which licence?

## Findings

Pages and code were read on 2026-12-25. "Checked locally" means that a script counted fields in real session files and printed totals only.

### Claude Code

- Session files repeat one request on several lines, one per content block. Count each request once.
- `usage.cache_creation` splits writes into five minutes and one hour. The price is 1.25 and 2 times the input price ([Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)). Checked locally: main sessions write only one-hour entries, sub-agents only five-minute entries.
- `input_tokens` leaves out cache reads and writes. `output_tokens_details.thinking_tokens` is part of `output_tokens`.
- Sub-agents write to `<session>/subagents/`.
- Lines with the model `<synthetic>` are not API calls.
- People report output counts that stay partial in session files, mostly for sub-agents ([ccusage 888](https://github.com/ccusage/ccusage/issues/888), [ccusage 938](https://github.com/ccusage/ccusage/issues/938), [claude-code 22686](https://github.com/anthropics/claude-code/issues/22686)). Checked locally: 2 of about 81,000 requests.
- The official total for a whole run, sub-agents included, is `modelUsage` on the `result` line of a headless run. `usage` on the same line leaves sub-agents out, and a resumed run includes earlier spend. `total_cost_usd` is an estimate made by the tool ([cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking)).
- Telemetry sends one `claude_code.api_request` event per request with `request_id`, `input_tokens` (without cache), `cache_read_tokens`, `cache_creation_5m_tokens`, `cache_creation_1h_tokens` (from 2.1.300), `output_tokens`, `speed`, `query_source`, `cost_usd` and `request_status` ([monitoring](https://code.claude.com/docs/en/monitoring-usage)). The `request_id` has the same form as `requestId` in session files, `req_011…`.

### Codex

- Newer versions write a `token_usage_record` per provider response, with `response_id`, `turn_id` and `usage`. Older ones write only `token_count` events with a running total.
- A `token_count` event can repeat without a new request.
- Records cover compacted and interrupted turns that events leave out. Checked locally: 503 of 516 files have equal totals, and in 13 the records hold more.
- A forked or sub-agent session can copy its parent's history into its own file. Other tools counted such files up to 91 times too high ([ccusage 950](https://github.com/ccusage/ccusage/issues/950), [ccusage 897](https://github.com/ccusage/ccusage/issues/897)). Checked locally: 2 forked and 73 sub-agent files; the pairs that were compared share no response id.
- `input_tokens` includes cached input, and `output_tokens` includes reasoning. Checked locally: `total_tokens` equals input plus output in 23,867 of 23,869 events.
- Telemetry exists through `[otel]` in the user's own `config.toml` and reports no cost ([Codex configuration](https://developers.openai.com/codex/config-advanced)).

### Grok

- `~/.grok/sessions/<folder>/<session>/usage.json` holds the session total and each turn, per model, with `costUsdTicks` (10,000,000,000 ticks to a dollar). `grok usage <session>` prints it. Checked locally: 12 files; total equals input plus output, so cached input and reasoning are inside them.
- Session totals include history taken over by a resume or fork. Turns do not have to be added to the session total.

### OpenCode

- `opencode.db` holds `tokens` per assistant message, in `session_message` for version 2 and `message` for older sessions. Checked locally: `input` leaves out the cache, and `reasoning` is **not** part of `output`.
- `cost` is often 0 although tokens were used.

### Antigravity

- `agy -p --output-format json` returns `input_tokens`, `output_tokens`, `thinking_tokens`, `cache_read_tokens` and `total_tokens` ([headless mode](https://antigravity.google/docs/cli/headless)). In its examples the total equals input plus output.
- Interactive sessions keep usage in protobuf inside SQLite files, without a published format.

### Providers and gateways

- Anthropic's organization cost and usage reports need an administrator key and are grouped by day ([usage and cost API](https://platform.claude.com/docs/en/manage-claude/usage-cost-api)).
- Vercel AI Gateway returns the exact `total_cost` of one generation when its id is known, and otherwise daily totals per model ([gateway usage](https://vercel.com/docs/ai-gateway/observability-and-spend/usage)).

### Open source

| Project | Licence | Use here |
| --- | --- | --- |
| [ccusage](https://github.com/ccusage/ccusage) | MIT | Rules for Claude duplicates and copied Codex history |
| [codeburn](https://github.com/getagentseal/codeburn) | MIT | Documents the storage of about 45 tools, Grok and OpenCode among them |
| [tokscale](https://github.com/junhoyeo/tokscale) | MIT | Second opinion on the same formats |
| [LiteLLM price file](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json) | MIT outside `enterprise/` | One-hour write prices for all 26 Anthropic models, search prices |
| [models.dev](https://github.com/anomalyco/models.dev) | MIT | Already the catalog's price source; has no one-hour price |

## Recommendations

- Take the identity and counts from the tool's own per-request record.
- Use a tool's session total only to check the sum, never to add to it.
- Learn the formats from ccusage and codeburn, but write small readers here.
- Take one-hour and search prices from the LiteLLM file.

## Limitations

- Telemetry was read about, not captured. The orchestrator compares it with a session file after the release.
- Local checks cover one machine and the versions installed there.
- No documented field says that a subscription request was paid with extra usage credits.

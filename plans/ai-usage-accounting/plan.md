# AI usage and cost accounting

Project: PROJ
Issue: PROJ-1309
Goal: AI usage and cost accounting

## Summary

Projects records token usage, prices it and shows it on several screens. The figures are not yet correct or complete, and money that was paid is mixed with what the tokens would cost at API prices. This plan corrects the figures first, then captures what is missing, then separates the money, and only then adds groupings and screens.

It extends what exists: the usage ledger, the versioned price catalog, the usage summary, the reports and the execution tree. It adds no second accounting system.

What was checked on 2026-12-25, in the code at `eea714391` and in the session files of one machine (counts only, no content):

| Finding | Evidence |
| --- | --- |
| Token totals count some tokens twice | `ai-usage-summary.tsx`, `ai-delivery-drilldown.ts`, `ai-delivery-cost-data.tsx`, `runs-grid-model.ts` |
| Five places calculate cost, with three different rules | Usage summary, AI reports, two statistics queries, runtime rollup |
| Only the default account folder is read | `findTranscript` in `cli/src/daemon/session-artifacts.ts` |
| Claude sub-agent files are never read | 59 million tokens in the 2,500 newest files |
| Claude main sessions write only one-hour cache entries | 64.9 million of 64.9 million write tokens, priced as five-minute writes |
| Codex repeats events | The reader's sum equals the file's own total in 446 of 516 sessions; without repeats it is 516 of 516 |
| Codex now stores exact records per response | `token_usage_record` in 516 of 593 files, with 1.85 million tokens the events leave out |
| Session files copied to a second project folder | 136 sessions; one copy always holds every request, and it is not always the first one found |
| Grok, OpenCode and Antigravity report tokens themselves | `usage.json`, `opencode.db`, `--output-format json` |

One suspicion was not confirmed: that Claude Code's first line per request holds a partial output count. It held the full count in all but 2 of about 81,000 local requests. Other people report it for other versions, so the readers keep the largest count anyway.

The research, with links and licences, is in [How coding tools report token usage](research/01-how-coding-tools-report-usage.md).

## Decisions

- [Meaning of token counts](decisions/D01-meaning-of-token-counts.md)
- [Identity of a usage record](decisions/D02-identity-of-a-usage-record.md)
- [Owner of a request in a shared session](decisions/D03-owner-of-a-request-in-a-shared-session.md)
- [Usage source of each coding tool](decisions/D04-usage-source-of-each-coding-tool.md)
- [Three amounts of money](decisions/D05-three-amounts-of-money.md)
- [How a request was paid](decisions/D06-how-a-request-was-paid.md)
- [Sources of model prices](decisions/D07-sources-of-model-prices.md)
- [Complete, partial and unavailable usage](decisions/D08-complete-partial-and-unavailable-usage.md)
- [Budgets warn and never refuse](decisions/D09-budgets-warn-and-never-refuse.md)
- [Who sees usage money](decisions/D10-who-sees-usage-money.md)
- [Use of open source usage tools](decisions/D11-use-of-open-source-usage-tools.md)
- [Work left for later](decisions/D12-work-left-for-later.md)

## Phases

| Phase | Name | Issues | Brief |
| --- | --- | --- | --- |
| 1 | Token totals and cache savings | PROJ-1310, PROJ-1311 | briefs/01-token-totals-and-cache-savings.md |
| 2 | Usage records by request | PROJ-1312, PROJ-1313 | briefs/02-usage-records-by-request.md |
| 3 | Claude Code session usage | PROJ-1314, PROJ-1315, PROJ-1317 | briefs/03-claude-code-session-usage.md |
| 4 | Codex session usage | PROJ-1316 | briefs/04-codex-session-usage.md |
| 5 | Grok, OpenCode and Antigravity usage | PROJ-1318 | briefs/05-grok-opencode-and-antigravity-usage.md |
| 6 | Prices and one cost calculation | PROJ-1319, PROJ-1320, PROJ-1321 | briefs/06-prices-and-one-cost-calculation.md |
| 7 | Request telemetry and interactive sessions | PROJ-1322, PROJ-1323 | briefs/07-request-telemetry-and-interactive-sessions.md |
| 8 | Daily totals and budget warnings | PROJ-1324, PROJ-1325 | briefs/08-daily-totals-and-budget-warnings.md |
| 9 | Usage by brief, phase, plan, session and agent | PROJ-1326 | briefs/09-usage-by-brief-phase-plan-session-and-agent.md |
| 10 | Usage panels | PROJ-1327 | briefs/10-usage-panels.md |
| 11 | Usage history | PROJ-1328 | briefs/11-usage-history.md |
| 12 | Usage and cost guide | PROJ-1329 | briefs/12-usage-and-cost-guide.md |
| 13 | Usage corrections before the release | PROJ-1404, PROJ-1405, PROJ-1406 | briefs/13-release-corrections.md |
| 14 | Plan reads in usage and remaining corrections | PROJ-1326, PROJ-1405, PROJ-1406 | briefs/14-plan-reads-and-remaining-corrections.md |

Phase 3 needs Phase 2. Phases 4 and 5 need Phase 3. Phase 6 needs Phases 1 and 2. Phase 7 needs Phases 3 and 6. Phase 8 needs Phase 6. Phase 9 needs Phase 8. Phase 10 needs Phase 9. Phase 11 needs Phases 9 and 10. Phase 12 comes after the release. Phase 13 needs Phases 1 to 11 and comes before the release. Phase 14 needs Phase 13 and also comes before the release.

Claude Duet writes Phases 1 to 11 in the cloud, from this folder. The orchestrator reviews, merges, releases, runs the machine steps in the runbook, and writes Phase 12.

## Impact

| Area | Status | What changes |
| --- | --- | --- |
| Usage ledger and `ExecutionUsage` | Affected | Phases 2, 6 and 8 |
| Price catalog | Affected | Phase 6 adds two rates and a second price source |
| Session readers in the CLI | Affected | Phases 3, 4, 5 and 7 |
| Preferences | Affected | Phase 8 changes `usage.budget` |
| Reports and statistics | Affected | Phase 6 |
| MCP `usage.summary` | Affected | Phases 6 and 9 |
| Fleet limits, Token Pass and quota readings | Reused | They measure what is left, not what was spent, and stay separate |
| Transcript upload | Not applicable | Usage sends counts only and never depends on it |
| Billing service | Not applicable | These amounts are estimates for people, not invoices |

## Risks

- **The API must be released before main moves.** Installed tools rebuild from main and would send fields that the live API refuses.
- **The local evidence disappears.** Claude Code deletes old session files, after 30 days unless `cleanupPeriodDays` says otherwise. The re-read has to run soon after the release.
- **Totals will change.** Some screens go down by almost half, and costs of cache writes go up. The release note says why.
- **Another delivery changes the same files.** `feature/low-friction-agent-launches` touches `rex-forwarder.ts`, `run-command.ts`, `runtime.ingest.service.ts`, `delivery.prisma` and the preference catalog. Each phase merges main first.
- **Tool formats are not promised.** Each reader is tested on real records and reports what it does not know instead of guessing.

## Acceptance criteria

- [ ] The same execution shows the same tokens and money on every screen, in reports and through MCP.
- [ ] Reasoning and cached tokens are counted once.
- [ ] A repeated or corrected reading updates one record.
- [ ] A model switch prices each request by its own model.
- [ ] Five-minute and one-hour cache writes have different prices.
- [ ] A session total never reaches the long-context price.
- [ ] Sub-agent usage appears once, under its parent.
- [ ] A resumed, copied or forked session adds only new requests.
- [ ] A later price change leaves earlier amounts unchanged.
- [ ] A tool without a reader shows unavailable, not zero.
- [ ] A run paid by a subscription shows no cash and a non-zero API-price value.

## Verification

- Each phase runs the test files its Brief names and the typecheck of each package it touches.
- The orchestrator runs the full typecheck and the database tests on the integration branch before the main pull request.
- After the release, the orchestrator compares three real sessions with an independent count, as the runbook describes.

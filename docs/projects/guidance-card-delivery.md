# Guidance card delivery

Contextual cards are authored as guidance revisions under `projects/cards/`.
The seed publishes those revisions through the existing canary and stable
release process while retaining console ownership. Delivery claims are stored
separately from resolution exposures, because resolving a revision does not
establish that a tool result carried it. The claim key is the session ID and
card digest; a conflict-safe insert permits one winner under concurrency.

Triggers: the MCP adapter calls `POST /guidance/cards/deliver` after a
successful `issue_create`, `issue_comment`, `session_start` as orchestrator or
`session_end`. The server picks the card (Where work goes, Delegation, Finish,
Planning), skips Finish when the Execution has a report, and offers Planning
when two or more ungrouped issues were created in the session (tracked durably
in `guidance_session_issues`). Cards are chosen by harness and role through the
normal resolver, filtered by the organization's enabled agent features, then
claimed. The result gains a `guidance` field and one text line.

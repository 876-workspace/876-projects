# No context window in the sheet

Status: accepted (proposed; owner 2026-12-14)

## Context

The Claude app sheet shows the current conversation's context window. Projects sees accounts and runs, not one open conversation.

## Decision

The sheet shows account limits only. Context use stays in the harness, and on run and execution pages where Projects already records tokens.

## Consequences

No new collection is needed. If harnesses later report live context per session, it belongs in Live view, not the usage sheet.

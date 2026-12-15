# Agent state comes from Runs and the Live View presence rules

## Context

The stale "Active now" incident (TRI-1) happened because a second place computed "active" its own way. The Delivery finalization rules: presence expiry never completes work, and stale non-terminal work shows as needing attention.

## Decision

- My Work shows at most seven agent states, derived from Run, Execution and Issue:
  - Running
  - Needs input
  - Needs approval
  - Failed
  - Stale
  - Ready for review
  - Canceled
- "Running" and "Stale" come from the same presence resolver that Live View and the fleet board use. Phase 2 finds it and imports it. It does not write a new one.
- No "accepted" state. If the person wants changes, "Request changes" starts a new Run on the Issue (D08).

## Consequences

If the resolver turns out to live only in the web app, Phase 2 moves it to the API module that owns presence, and both callers use it.

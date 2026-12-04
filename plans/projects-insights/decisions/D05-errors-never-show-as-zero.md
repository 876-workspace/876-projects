# Failed and unavailable data never shows as zero or empty

## Decision

- A metric that can't be calculated returns `status: 'unavailable'` with a code and message. It never returns `"0"`.
- Insight tiles have distinct states: loading, ready, empty (a real zero, said in words: "No blocked Issues"), error (with retry), unavailable (module off, permission missing or source down, with the reason), stale (shows "as of" time).
- My Work and Home never show "You're clear" when a section failed or its module is off.

## Rationale

Owner's empty My Work looked like "nothing assigned" while the cause was elsewhere. Numbers people act on must be trustworthy.

## Consequences

Every Phase 3 component and every consuming page has a test for the error and unavailable states.

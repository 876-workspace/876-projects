# Name of an idle Token Pass window

## Context

The reader names a window only from the response's own start and reset times. Between uses both are null, so the window was stored as `unknown`.

## Decision

A Token Pass window with neither time is the documented 5-hour window: `five_hour`, 300 minutes, no reset time. A window with only one of the two times, or a reset before its start, stays `unknown`.

## Rationale

Vercel documents one window length, 5 hours, for the only tier that has a window. The live response on 2026-12-19 also spanned exactly 5 hours. Using one name keeps the idle and active readings on the same row and the same history.

## Consequences

If Vercel adds a tier with another window length, an idle window is misnamed until its first use.

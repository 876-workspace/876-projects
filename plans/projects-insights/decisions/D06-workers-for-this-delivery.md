# Workers for this delivery

## Context

Owner asked for Gemini Neon medium workers. On 2026-12-04 at 12:50 UTC every Gemini account (agy, agy2, agy3, agy4) had 0–0.5% of its weekly quota left. Codex had 22% left; claude2 had 88%.

## Decision

Following the fleet worker order: backend phases on Codex Sol medium (`codex-sol`); UI phases and any phase Codex can't finish on claude2 Sonnet high (`claude2-sonnet-high`). Documentation waits for Gemini quota, else Hydrogen. At most two workers at once on hz-main.

## Consequences

When Gemini resets, remaining phases may move to `agy*-neon`. Each worker gets one whole phase and one Brief.

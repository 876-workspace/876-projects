# Workers for this delivery

## Context

Owner, 2026-12-04: "Neon will drive this, Neon high." At planning time every Gemini account (agy, agy2, agy3, agy4) had 0–0.5% of its weekly quota left and Codex had 0–4% of its five-hour window. Phases 1 and 2 were launched first on claude2 Sonnet high to start the work.

## Decision

- Phases 1 and 2 finish on claude2 Sonnet high, which is already running them.
- Every later phase runs on Gemini Neon high (`agy1-neon`, `agy2-neon`, `agy3-neon`), one whole phase per worker. A worker that runs out of quota writes a partial report and the phase continues on the next agy account. Never `agy4-neon` (its launches exit at once); agy4 is for Hydrogen docs only.
- If every Gemini account is out and the work can't wait, use claude2 or claude3 Sonnet high. Never Opus, never the main `claude` account.
- Documentation runs on Neon high or Hydrogen.
- At most two workers from this delivery at once on hz-main, and only through `eight76 delegate --brief`.

## Consequences

Phases wait for Gemini quota to reset. The orchestrator checks `eight76 fleet status` before each launch and records the worker in the runbook.

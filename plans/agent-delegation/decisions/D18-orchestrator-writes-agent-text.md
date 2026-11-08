# D18 — The orchestrator writes all agent-facing text; workers install it verbatim

Status: accepted (user, 2026-11-08: "I would want all MCP guidance to be added / updated in this run to be written by you").

## Context

Agent-facing text decides how every future agent uses 876: MCP instructions, guidance seeds, cards, troubleshooting artifacts, tool descriptions, hook context, the worker prompt, notices, recovery reports and error messages. Phase workers run on cheaper models and would each write their own fragments. Live guidance editing exists (versioned API artifacts, MCP live pickup, Console editor), but seeds, bundled startup instructions and code strings still come from this repository.

## Decision

- All agent-facing text for this run lives in `plans/agent-delegation/guidance/`, written by the orchestrator session at high effort, with an install map (`guidance/README.md`).
- Workers install it verbatim and interpolate only `{placeholders}`. Missing text becomes `TODO(guidance): <purpose>` and is listed in the report; the orchestrator writes and installs it during review.
- Texts are written for the feature filter (one rule per sentence), the 120-word card limit, and the vocabulary (`sdk/src/vocabulary.ts`).
- No change to the guidance mechanism in this run: no central code folder of default texts, and the MCP's startup instructions stay bundled. Both are possible follow-ups.

## Consequences

- After deploy, the user publishes the drafted guidance revisions (canary, then stable) in Console or through the API; cards publish automatically.
- The MCP package must be rebuilt and reinstalled for new sessions to start with the new bundled charter and defaults.

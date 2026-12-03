# Harness checks with the cheapest model under a temporary Issue

## Context

Setup should prove each harness installation works with 876 Projects, including sub-agents in the live view,
without leaving test records.

## Decision

Each launch harness in the catalog gets `setupCheck: { model, effort }`: the cheapest model at the lowest effort
(for example Claude Haiku at low effort, a small Codex model at low effort, Gemini Hydrogen at its lowest
level). `eight76 setup check` creates one temporary Issue titled `Setup check`, launches each installation
through the delegation service with a one-line task, confirms the session and, where the harness has
sub-agents, one test sub-agent, records the result on the installation, then deletes the Issue with its Run,
sessions and executions.

## Rationale

The check uses the same path as real work, so it proves what matters, and deleting the records keeps Projects
clean.

## Alternatives considered

- Probe with `--version` only: proves the binary exists, not that sign-in, MCP and hooks work.

## Consequences

A check costs a few cheap model turns per installation; it runs only when asked.

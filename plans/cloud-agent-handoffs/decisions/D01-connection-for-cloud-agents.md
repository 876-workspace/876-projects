# Connection for cloud agents

## Context

Cloud agents have a shell and Git, but not `eight76` or the MCP server. Reports committed to a branch reach Projects only when someone imports them.

## Decision

Cloud agents call a small HTTP API with a key that belongs to one handoff.

## Rationale

The owner chose it on 2026-12-22. It was tested from Claude Duet, needs only `curl`, and saves reports in Projects directly.

## Alternatives considered

- A plugin or remote MCP connector: the owner does not want one.
- GitHub events only: they show pushes and pull requests, and leave the reports in the branch.
- Give the agent an existing service key: it can do far more than report progress.

## Consequences

The API address must be allowed in the agent's network settings once. Projects knows only what the agent sends.

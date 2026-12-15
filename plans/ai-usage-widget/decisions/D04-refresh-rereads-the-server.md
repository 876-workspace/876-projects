# Refresh rereads the server, not the machines

Status: accepted (proposed; owner 2026-12-14)

## Context

Machines read quotas every five minutes (`USAGE_COLLECTION_INTERVAL_SECONDS`). Forcing a provider read from the browser would spend provider rate limits and needs a machine command path.

## Decision

The refresh button refetches `GET /api/usage/summary`. The sheet shows how old the newest reading is ("Read 2 min ago") so people know what they are looking at.

## Consequences

A reading can be up to five minutes old. A "read now" command can be added later through the daemon if people ask.

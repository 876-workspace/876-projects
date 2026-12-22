# Limits of the progress key

## Context

The key will sit in a chat transcript.

## Decision

- The key starts with `pjho_` and is accepted only by the `/handoff` routes. Every other route refuses it.
- It reads the Briefs of its handoff and the Decisions of their plan, and reports on those Briefs. Nothing else.
- It lasts 7 days by default and 30 at most.
- Only its SHA-256 hash and last four characters are stored. The full key is returned once.
- An orchestrator can replace or revoke it at any time, and closing the handoff revokes it.
- A handoff accepts 60 requests a minute.

## Rationale

The worst a leaked key can do is add false progress to a few Briefs, which review catches before merge.

## Alternatives considered

- A general API key with scopes: a larger feature (PROJ-420), and more dangerous in a chat.
- A key for one hour: long runs would lose their key partway.

## Consequences

The agent cannot create Issues, change Briefs or read other projects. It puts follow-up work in its report.

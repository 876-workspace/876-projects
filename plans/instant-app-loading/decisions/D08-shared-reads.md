# What may be shared between requests

## Context

Workers do not share memory reliably, so each page repeats its access reads. Keeping access answers longer would be faster, but could let someone in after they lose access.

## Decision

- Within one request, each read happens once.
- The Projects platform app id may stay in Worker memory, because it is the same for every organization in a deployment.
- The existing 30-second session answer stays as it is. So do the Projects API's existing 60-second answers for people, memberships, subscriptions and member lists.
- Permissions, entitlements, modules and flags are not kept between requests, and nothing new is.
- Reads of one service that are needed together are combined into one request where that service can answer them together. A burst of separate requests to a quiet service can start one Worker instance each.
- Only settled values are kept in Worker memory, never a pending request.

## Rationale

The delay comes from the number of rounds and from cold starts, not from repeats between requests. Fewer, combined requests fix both without weakening access.

## Alternatives considered

- Keep access answers for a minute: fewer reads, but a removed member keeps access for that minute.

## Consequences

A permission change applies on the next request, as today. A removed membership can be seen for up to 60 s in Projects, also as today, but the permission check beside it is always current and refuses the person.

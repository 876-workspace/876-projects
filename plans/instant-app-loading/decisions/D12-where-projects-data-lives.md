# OPEN: Where Projects data lives

## Context

The Projects database is in Germany, because hosted databases ran out of free transfer within hours. Its web app and Core are in the eastern United States, and most users are in Jamaica.

## Decision

Recommended default: leave the database and the Projects API where they are. Settle the question from PROJ-1201 after Phase 3, when a page needs one or two requests to Germany before it shows, instead of about nine.

## Rationale

One crossing costs about 0.28 s, measured on 2026-12-24 over 175 pairs of requests. Nine in a row cost about 2.5 s. Phase 3 removes most of them without moving anything. The one or two that stay are still noticeable, so this question matters more than it first seemed.

## Alternatives considered

- Move the database to a server in Virginia: closest to users and Core, at a monthly cost and with a migration.
- Move the web Worker to Germany: shortens Projects reads and lengthens every Core read.

## Consequences

No phase depends on the answer.

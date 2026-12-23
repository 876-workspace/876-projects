# OPEN: Where Projects data lives

## Context

The Projects database is in Germany, because hosted databases ran out of free transfer within hours. Its web app and Core are in the eastern United States, and most users are in Jamaica.

## Decision

Recommended default: leave the database and the Projects API where they are. Settle the question from PROJ-1201 after Phase 3, when the frame needs one Projects request instead of about six.

## Rationale

One crossing costs about a tenth of a second, which may be acceptable. Six in a row are not, and Phase 3 removes them without moving anything.

## Alternatives considered

- Move the database to a server in Virginia: closest to users and Core, at a monthly cost and with a migration.
- Move the web Worker to Germany: shortens Projects reads and lengthens every Core read.

## Consequences

No phase depends on the answer.

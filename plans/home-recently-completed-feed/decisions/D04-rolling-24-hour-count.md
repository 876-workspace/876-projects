# Rolling 24-hour count

## Context

The count line needs a period. Home is rendered on the server, which does not know the viewer's time zone.

## Decision

The count covers the last 24 hours from the request time: total, by agents and by people. The label reads "in the last 24 hours".

## Rationale

A rolling window is correct for every viewer with no time zone input and no midnight reset to zero.

## Alternatives considered

"Today" in the viewer's time zone: reads better, but needs the client to send a day start and gives wrong numbers when it does not.

## Consequences

The rows are not limited to 24 hours; they show the newest closes even after a quiet day. When the count is zero the line says so and the rows still show.

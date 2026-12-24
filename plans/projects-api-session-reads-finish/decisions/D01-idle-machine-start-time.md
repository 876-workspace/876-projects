# Idle machine start time

PROJ-1206 asked for queued work to start on an idle machine within 10 s, which needs either frequent polling or a push signal from the API. Queued work starts within 60 s on an idle machine, through command polling that backs off to 60 s when idle and resets on activity, because a push channel is new infrastructure and 10 s polling would undo most of the saving. A push signal can be planned separately if 60 s proves too slow.

## Alternatives

- Poll every 10 s while idle: about 8,600 extra requests a day per machine.
- Durable Object or long-poll push: new infrastructure and a new failure mode.

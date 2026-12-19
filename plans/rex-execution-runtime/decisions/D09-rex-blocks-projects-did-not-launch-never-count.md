# Which Rex blocks Projects adopts

## Decision

The forwarder adopts a block when its label is a Projects execution id (a recipe launch) or when a harness hook registers a session whose environment holds `REX_BLOCK` (any session a person or orchestrator started inside Rex, orchestrators included). Other blocks (shells, dev servers) are not sessions and are reported only as machine load.

## Consequences

People can start orchestrators straight in Rex and still appear in Live View with their block attached.

# Place of coordination

## Context

The proposal makes Rex the authority for the fleet. Rex runs terminals. The 876 daemon already has the queue, the measured costs, the process scanner, the cleanup and the connection to 876 Projects.

## Decision

- The 876 daemon on each machine decides when a heavy command starts there, and sets its limit.
- 876 Projects holds what the organization sees: machines, waiting work and messages.
- Rex keeps running terminals. No new service, and no second hierarchy beside runs, sessions and workers.

## Rationale

A machine must protect itself while the API or the network is down.

## Alternatives considered

- **Rex as the authority.** It would copy what the daemon does, and agents outside Rex would be missed.
- **Decisions in the API.** Each command would wait for a request, and an outage would stop work or protection.

## Consequences

Two machines never lock each other. The API only suggests a machine (D08).

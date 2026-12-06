# Each installation syncs directly from the upstream sources

## Context

876 Projects is an open-source application that others can self-host. A central 876 catalog service was suggested in planning discussions.

## Decision

Every installation (Cloud and self-hosted) runs the same sync against models.dev and OpenRouter. No 876-hosted catalog endpoint is built. Installations without outbound network use the bundled snapshot (D02). Private observations never leave the installation.

## Rationale

No extra service to run, no dependency of self-hosted installations on 876, and the upstream sources are free and public.

## Alternatives considered

- A hosted normalized catalog: a new service to operate, with nothing to add over models.dev today.

## Consequences

None beyond D02 and D15.

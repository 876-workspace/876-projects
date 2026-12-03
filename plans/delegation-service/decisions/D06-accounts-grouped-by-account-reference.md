# Accounts grouped by account reference, with a lapsed status

## Context

The daemon computes an account reference per install (`cli/src/daemon/accounts.ts`,
`sdk/src/agent-daemon/account-ref.ts`): an identity reference when the sign-in file names the provider
account, a confirmed-link reference when the owner linked installs, or an install reference (machine and
config folder) otherwise. Fleet output lists one entry per stored account row, so the same subscription
read by two machines or two installs appears more than once, and expired plans still appear.

## Decision

Fleet output (`buildFleetAccounts` in `apps/api/src/modules/delivery/delivery.machine-service.ts`, and
`quotaCheckIn` in `sdk/src/machines.ts`) returns one entry per account reference, merging readings by
taking the freshest reading per window, and lists the machines and installs behind it. An owner marks a lapsed
subscription with the existing `disabled` account status (`eight76 accounts disable <accountKey>`, and
`enable` to undo); disabled accounts are left out of availability and quota text, and listed only on
request. No new status value is added.

## Rationale

The reference already exists; output just ignores it. Lapsing is the owner's call until setup discovery
(PROJ-288) can detect it.

## Alternatives considered

- Detect lapsed plans from stale readings: a stale reading also means a broken reader (PROJ-259).

## Consequences

Installs with no identity in their sign-in file stay separate until the owner links them with the existing
account link command.

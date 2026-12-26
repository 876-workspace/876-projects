# Coordination switch

## Context

The owner wants to turn this on and off, choose whether agents know about it, and try it before trusting it.

## Decision

One preference, `fleet.coordination`, for the organization, with an override for one machine:

| Setting | Commands | Limits | What agents are told |
| --- | --- | --- | --- |
| `off` (default) | Run as today | None from this plan | Nothing |
| `watch` | Never wait | Set and recorded, not enforced | Nothing |
| `on` | Wait for memory, for a limited time | Enforced | One short line, and messages |

- A machine override in `~/.876/machine.json`, `coordination`, wins over the preference.
- `EIGHT76_GUARD=off` still turns the guard off for one command or session.
- A change reaches a machine within one heartbeat, without a restart.

## Rationale

Watch gives the figures that show whether On is safe. An agent that is told about a system that is off acts on it for nothing.

## Alternatives considered

- **A switch for each part.** More settings than one person wants to manage in a trial.
- **An environment variable on the API**, as Issue claims have. It needs a release for each change.

## Consequences

Every part reads the setting from one function. No other code decides whether coordination is on.

# Limited waiting

## Context

An earlier queue held checks for more than 15 minutes, and the owner had it bypassed. Agents that are refused find another way around, or stop.

## Decision

- A heavy command waits at most `fleet.coordinationWaitSeconds`, 180 by default, from 0 to 900.
- When the time is over, the command runs in its own limit (D05). It is never refused.
- The one exception is a command whose measured need is larger than the memory of the machine. It runs too, and the first line says that it will probably end, and which machine fits.
- While it waits, the command prints one line at the start and one each minute: what it waits for, and when it runs at the latest.
- Exit code 75, "host busy", is removed from the guard.

## Rationale

With a limit for each command, starting too early costs one command and not the machine. So waiting is an advantage and not a condition.

## Alternatives considered

- **Refuse, and let the agent come back.** Agents forget, poll, or run the command another way.
- **Wait without a limit.** That is the version the owner removed.

## Consequences

Two large commands can run at once on a small machine after the wait. The limits then decide which one ends.

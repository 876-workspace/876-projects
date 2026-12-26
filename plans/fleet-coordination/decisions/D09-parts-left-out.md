# Parts of the proposal left out

## Context

The plan started from a proposal written with Codex, without access to the code.

## Decision

| Part | What happens instead |
| --- | --- |
| Rex as the authority of the fleet | The daemon keeps it (D01) |
| Agents run `eight76 exec` for every heavy command | The guard and the scanner act without them. `eight76 heavy --background` is there for an agent that wants it |
| A reservation is required before a heavy command | A limited wait (D03) |
| Reservations for development servers | They are measured as running work, and never wait |
| New commands `fleet capacity`, `queue wait` and `agents inspect` | `eight76 fleet board`, `heavy queue` and `projects_read` already answer this |
| A new cleanup service | The cleanup service of the daemon is extended |
| Resuming a conversation by itself | Not planned. The result of a background command arrives as a message |

## Rationale

Each of these exists already, or would bring back the waiting that stopped work.

## Alternatives considered

- **Build the proposal as written.** It would replace working code with a second version of it.

## Consequences

The first phases connect existing parts. Only messages and scopes for commands are new.

# Messages between agents

## Context

A Claude session cannot reach a session of another account, or a Codex worker. 876 Projects already delivers notices about workers to sessions, through hooks and MCP.

## Decision

- A message is an execution notice of the kind `agent.message`, with a sender, a text of up to 1,000 characters, an optional reply reference and an expiry of 24 hours by default.
- An agent can write to one session, to the sessions of a Run, or to the root sessions of a machine. Only people and the daemon can write to a whole organization.
- A message is information. It never gives a permission, never starts a session, and never interrupts a tool call. The text shown to an agent says who sent it, and that it is not an instruction from the user.
- Access follows projects: a caller can write only to sessions in projects it may read.
- Limits: 30 messages an hour for each sender, and 10 unread for each pair.
- Messages work only while the switch is On.

## Rationale

The delivery exists and works for Claude Code, Gemini and Cursor, and for every tool that calls the 876 MCP server.

## Alternatives considered

- **A separate mailbox service.** A second delivery path to maintain.
- **Typing into the terminal of the other agent.** It interrupts work and looks like the person's own words.

## Consequences

A tool without hooks reads its messages with its next 876 call, or with `eight76 messages`. An idle session reads them when it goes on.

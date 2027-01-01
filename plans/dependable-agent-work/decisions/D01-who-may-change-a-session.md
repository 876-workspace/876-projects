# Who may change a session

Status: agreed

## Context

Anyone with write access to a Project can change or end each agent session in it. PROJ-1496 holds a table for records of another session, and nothing enforces it for sessions.

## Decision

The server decides, from the owner of the session and its state:

| Write to a session | Its own agent | Another session of the same person | Another person | Admin of the organization |
| --- | --- | --- | --- | --- |
| Live session: update, end | Yes | After a takeover. A parent may end a child without a live process | No | Yes, recorded |
| Ended session: close what is left | Yes | Yes, recorded | No | Yes, recorded |
| Read | Yes | Yes | By project role | Yes |

A call with the credential of a person that names a session of that same person counts as that person's. 876 cannot tell two chats of one person apart by the credential, so the tools keep their own check for that. A worker keeps its present limits: its own session and its direct children.

## Consequences

A member who wants to stop the agent of a teammate asks the teammate or an admin. The refusal says so.

---
'@876/projects-api': minor
---

The API answers the live records under `/delivery/live`: orchestrators with agent counts, the agents of one orchestrator, one agent and its todos, with pages, `expand[]` and the Project access rules of the live view.
`GET /delivery/live/changes` answers the records that changed since a cursor, with the ids of those that left and a new cursor. A cursor older than one hour gives `live/cursor-expired`.

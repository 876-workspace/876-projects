# Team tabs without team data

## Context

Production has no active teams and no issue has a team. The owner asked for one tab per team.

## Decision

Build team scopes, tabs and team names in full. A viewer with no readable teams sees no team tabs; rows with no team show the contributor's name on the right instead. Nothing is invented from projects. The owner is told that team tabs appear once teams are created and issues carry a team.

## Alternatives considered

Treat each project as a team: repeats project names and misleads once real teams exist.

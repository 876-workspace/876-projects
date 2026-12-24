# Tabs for each viewer

Supersedes the feed plan's D07 (scope chips).

## Context

The owner: replace Everyone, My projects, Mine and See all; start with Mine; one tab per team; regular users see theirs and their team's; admins see everyone.

## Decision

| Viewer | Tabs | Opens on |
| --- | --- | --- |
| Admin (unrestricted project scope) | Everyone, Mine, each team they belong to | Everyone |
| Member with teams | For you, Mine, each team | For you |
| Member without a team | For you, Mine | For you |

- For you: Mine, plus issues owned by my member teams, plus projects I am a member of directly or through `ProjectTeam`.
- Mine: assigned to me, closed by me, or closed by an agent run I started (D11).
- Team tab (`team:<id>`): issues whose `teamId` is that team. The server checks the team is readable; a forged id returns 422.
- Overflow menu: teams beyond the first two pinned, My projects, and Everyone for members.
- See all leaves the tab row and becomes "View completed activity" at the bottom of the card.
- Tabs scroll on one line on phones and never wrap; 44 px targets.

## Rationale

For you is the only way to show "mine and my teams" at once.

## Consequences

The API returns the tab list the viewer may pick (`scopes`), so the client never builds it.

# Quiet-day window

Supersedes the feed plan's D04 (rolling 24-hour count).

## Decision

The window is 24 hours. When it yields fewer than three rows for the chosen tab, the server widens to seven days and returns `windowSeconds: 604800`. The count line then reads "… in the last 7 days". Rows and counts always use the same window and scope.

Count line: "{n} issues completed in the last 24 hours", plus " · {g} goal(s)" and " · {r} release(s)" when present. Issues, goals and releases are listed, never added together. "by agents" leaves Home and stays in `counts.agents`.

## Rationale

A quiet day today leaves the card empty.

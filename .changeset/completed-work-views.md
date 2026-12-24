---
'@876/projects': minor
---

Give each viewer their own Home completed-work views. `recentlyCompleted` now lists the views the viewer may pick in `scopes` (default first), `completedScope` also accepts `for-you` and `team:<teamId>`, and leaving it out returns the viewer's default instead of `everyone`. "Mine" also includes work closed by the viewer or from an agent run they started.

---
'@876/projects-api': patch
---

End stale agent sessions from a one-minute schedule instead of from session reads, so reading a session no longer pays for it.

# Usage readers and fresh usage readings

Issue PROJ-1134 · Project PROJ

`eight76 usage` shows usage that is up to a day old. Two causes: the per-account readers for most Claude and agy accounts have failed since 2026-12-20 22:35 UTC (only claude4 and codex read), and the default command prints the server's stored fleet record without reading anything. Failed collectors also stop retrying ("no retry scheduled").

| Phase | Brief | Scope |
| --- | --- | --- |
| Phase 1 | briefs/01-readers-and-fresh-readings.md | Fix the failing readers, read locally by default, show failures, keep retrying |

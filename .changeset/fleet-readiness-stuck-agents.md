---
'@876/projects': minor
'@876/projects-api': minor
'@876/projects-app': minor
---

Fleet overhaul: Usage opens on what is ready now and what needs you, every limit reads as % used with one status, times show in local time, and Machines separates stuck agents with a confirm to mark them ended. SDK: add fleet readiness helpers: one status per usage limit (`usageLimitStatus`), account readiness (`fleetAccountReadiness`) and a per-harness "ready now" summary (`fleetReadyNow`), all on one freshness rule (`USAGE_FRESH_SECONDS`, 15 minutes). Machines now list stuck agents apart from live ones, and `machines.endStuckAgents` marks them ended. `USAGE_READING_STALE_SECONDS` is kept as a deprecated alias.

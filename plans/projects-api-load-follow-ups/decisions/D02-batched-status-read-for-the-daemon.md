# Batched status read for the daemon

The daemon reads each watched session separately every 15 s. It reads all of them with one request per tick, at 30 s, through a batched form of PROJ-1206's status view (`POST /delivery/agent-sessions/status` with up to 50 ids, or the batched form PROJ-1206 provides), skipping sessions with local harness activity in the last 30 s. A cancel that misses the daemon command channel then takes up to 30 s instead of 15 s; no stale or lost threshold changes.

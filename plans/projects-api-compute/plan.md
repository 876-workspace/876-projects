# Compute used by the Projects API

The Projects API makes about 85% of all Workers requests of the 876 account and most of its processor time. One route, the read of a single agent session, is over half of that. This plan makes that read cheap, makes the tools ask less often, and gives an independent orchestrator its own place in the live view.

| Phase | Title | Worker | Requires | Issues | Branch |
| --- | --- | --- | --- | --- | --- |
| 1 | Cheap session reads in the API | Claude Sonnet, high effort | none | PROJ-1206 | `perf/api-session-reads` |
| 2 | Fewer calls from the command line, hooks and MCP server | Claude Sonnet, high effort | none | PROJ-1206 | `perf/fewer-tool-calls` |
| 3 | Independent orchestrators in the live view | Claude Sonnet, high effort | none | PROJ-1205 | `fix/independent-orchestrators` |

Out of scope: moving the API off Workers, and any change to what a member or worker may read.

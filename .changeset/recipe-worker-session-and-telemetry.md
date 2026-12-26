---
'@876/agent-runtime': patch
---

Workers started from a launch recipe (`eight76 delegate` in Rex) now get a session id and, for Claude Code with usage tracking on, request telemetry. Their usage is stored when they end, for Claude Code and Codex. A native fallback and an offline launch also get a session id.

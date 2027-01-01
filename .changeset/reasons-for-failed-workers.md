---
'@876/agent-runtime': patch
---

A worker in Rex that fails to start, or fails later, reports the last error message of its own tool instead of only an exit status. This also works when Rex listens on a Unix socket, as it does after a normal installation.

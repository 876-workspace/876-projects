---
'@876/projects': patch
'@876/agent-runtime': patch
'@876/projects-api': patch
---

`eight76 run finalize --pr <url>` closes a merged pull request's work without a GitHub connection. The CLI confirms the merge with `gh` and git, and finalize moves the Run's Issue, its plan phase Issues and every Issue the pull request delivers to Done (an Issue it names as remaining, deferred, follow-up, related or out of scope stays open), completes their Goals, ends the Run's sessions and removes the merged branch's clean worktrees. `--run` is optional with `--pr`. The `eight76` and `876-projects-mcp` wrappers find node when it is not on PATH.

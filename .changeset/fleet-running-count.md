---
'@876/projects': patch
'@876/agent-runtime': patch
---

`fleet board` and the fleet text added to prompts no longer say `0 running` while Rex or delegated workers run: the running count now follows the machine's worker count, the same one its free slots follow from. The board no longer lists a process of a known session as `observed`.

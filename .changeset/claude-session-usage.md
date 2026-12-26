---
'@876/agent-runtime': minor
'@876/projects': minor
'@876/projects-api': patch
---

Claude Code usage is read from every configured account folder and every sub-agent file, each request once and with its largest counts. `eight76 usage rescan` compares the stored usage with the session files of this machine and, with `--apply`, stores what they hold.

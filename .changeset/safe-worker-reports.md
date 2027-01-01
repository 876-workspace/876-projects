---
'@876/agent-runtime': patch
'@876/projects-api': patch
'@876/projects-mcp': patch
'@876/projects': patch
---

Keys of OpenAI, Anthropic, xAI, Google, AWS, GitHub, Slack, npm, Stripe, Supabase and 876, and passwords in addresses, are removed from every report, handoff and end, on the machine and again before Projects stores them. A worker whose reports cannot be read for a moment is no longer recorded as failed, its report file is always taken, and a replacement is sent to a recovery report only when there is one. Rex stays healthy while its event stream is renewed, and faults in the link to it are logged.

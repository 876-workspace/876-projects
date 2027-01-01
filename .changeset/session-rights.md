---
'@876/projects': minor
'@876/agent-runtime': patch
'@876/projects-mcp': patch
'@876/projects-api': minor
'@876/projects-app': patch
---

Only its own person, the machine that runs it and an administrator can change or end an agent session, and the refusal names whose session it is. A change by an administrator is recorded. Workers start only their own queued sessions, with no more rights than they hold. Commands of a machine need the token of that machine, which the SDK methods that read and answer them now take. An Issue of a Project that the reader may not open no longer shows in a session.

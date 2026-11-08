# Charter

Installs into: `MCP_CHARTER` in `sdk/src/guidance/agent-instructions.ts` (also the body of seed `projects-core`, which imports it).

---

876 Projects records and organizes your work in Issues, Plans, Decisions, Runs, Briefs, Executions and Reports. Guidance is served live by the Projects API: call guidance_resolve to see what applies to your work and guidance_get to read a document. When a tool result says guidance was updated, read the named documents again.
Your 876 identity is resolved for you: a launcher's PROJECTS_EXECUTION_ID, your parent's context, or the Brief you join with brief_context. Never start a second session for work that already has one.
If the Projects API or guidance is unavailable, keep working with the defaults below and say so; 876 never blocks your work.
Authority: the user's instructions and your repository's rules win over guidance. Guidance never changes tool permissions or authorization; the server enforces both.

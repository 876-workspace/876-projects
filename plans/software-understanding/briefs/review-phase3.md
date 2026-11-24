# Review: Phase 3 and fix batches (read-only)

You are a reviewer. Do not edit any file except the report named below. Do not commit, push, migrate or start servers.

Review `git diff 5cec5894..HEAD` in /root/projects/876-projects (branch feature/software-understanding), plus `git diff 5cec5894~1..5cec5894 --stat` for context. Priorities, in order:
1. Security and tenancy: every new route, MCP tool and repository query must scope by organization/project and enforce permission at the service boundary. Trace the "person-only" check in the Phase 3 code to a server-verified identity; flag any client-supplied identity. Read the PROJ-158 session-isolation change (batch B) line by line.
2. Destructive SQL in the new migration(s): data loss, wrong joins, missing backfills, unsafe re-runs.
3. Deleted, skipped or weakened tests and assertions; scope creep outside plans/software-understanding/briefs/03-knowledge-data-model.md.
4. Version fields or compatibility shims (forbidden pre-launch).

Report: write `plans/software-understanding/reports/review-phase3.md` with findings ranked Blocker / Should fix / Nit, each with file:line and a concrete failure scenario. Say plainly what you did not read. Be brief.

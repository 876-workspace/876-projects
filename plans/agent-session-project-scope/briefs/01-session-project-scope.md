# Agent sessions see every project in the organization

## Objective
Fix GitHub issue #221 (`gh issue view 221`): agent sessions on this machine see only the INV project.

## Facts already established
- The live database has 19 projects in one tenant (organization `org_01a1ff8b315b746da5f6ce43bb774f94`); the owner (`PROJECTS_DEFAULT_USER_ID`) is lead of every one.
- The MCP (`/root/.local/bin/876-projects-mcp`, machine credential `/root/.876/machine-credential.json`) returns only INV from `projects_read resource project action list`, from any working directory, and PROJ/CORE keys return not found.
- `/root/projects/876/.876/project.json` names INV as the repository's project; its stale organization id has been corrected locally.

## Requirements
1. Find where an agent session or machine credential is narrowed to one project (session start, run or plan binding, manifest project, credential scope, project list filter) and make reads and writes cover every project the owning person can access in the organization. The manifest only chooses the default project for new records.
2. Keep organization isolation and the person's own project permissions as the upper bound.
3. Make `eight76 doctor` report a manifest organization that differs from the credential's organization, with the fix.
4. Tests for both.

## Constraints
- 7 GB host: run tests through `eight76 heavy --class test -- … --maxWorkers=1`, scoped to touched files. No full suites or full sdk tsc.
- Don't commit. Leave `plans/software-understanding/` alone. Don't write to the live database.

## Deliverables
Report at `plans/agent-session-project-scope/reports/01-session-project-scope-report.md` using the Report template in `.agents/rules/projects/templates.md`. Then exit.

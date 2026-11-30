# Fix PROJ-128

## Objective
Fix the issue(s) below in /root/projects/876-projects. Search for the existing owner before adding code; no compatibility shims.

## Issue

### Workers that ran and edited files are not reported as startup failures

## Problem
On 2026-11-23, claude-sonnet workers on foxy-boxy stayed in `starting` for their whole run and ended as `startup_failed`, although they edited files. agex_bac305cceb4b4c4c81fbc64ba0072990 also wrote its report file; 876 recorded only a synthetic partial report. agex_0a97a4622adf43229fbcbd58b2483936 edited five files and ended the same way. Orchestrators can mistake finished work for a failed launch.

## Cause on foxy-boxy
The daemon was started from a claude2 session and kept that session's variables. The claude-sonnet profile then pinned CLAUDE_CONFIG_DIR=/root/.claude, so Claude read /root/.claude/.claude.json, which has no 876 MCP server. Workers ran but never reached 876. After a clean-environment daemon restart and removing the pin, a probe worker connected, reported and exited normally.

## Expected
- The daemon does not inherit the caller's session variables when it starts.
- eight76 warns when a Claude profile has no 876 MCP server.
- A worker whose process produces output or changes files leaves `starting`; its end status reflects how it exited, and its written report is collected.

(PROJ-128)

## Constraints
- 7 GB host: run every test or typecheck through `eight76 heavy --class test -- … --maxWorkers=1`, scoped to the files you touch. No full suites, no full sdk tsc.
- Don't commit or switch branches. Leave `plans/software-understanding/` alone. Stay within this issue.

## Verification
Add or update tests that fail before the fix and pass after. Record exact commands and counts.

## Deliverables
Report at `plans/issue-fixes/reports/PROJ-128.md` using the Report template in `.agents/rules/projects/templates.md`. Then exit.

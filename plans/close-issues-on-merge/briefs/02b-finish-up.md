# Finish the close-out and clean up

You are the orchestrator for this finish-up. Work only on what is listed here. Do not start new code changes. Do not start other workers except where stated.

## Facts (already done, do not redo)

- PR #16 in raheemja/876-projects merged as commit f3cd117b4 ("Close Issues and Goals when a pull request merges").
- Tag v0.1.0-rc.15 is on f3cd117b4 and pushed. The release is live on hostbox and healthy: health endpoints 4030/health and 3008/login return 200, and services 876-projects-api and 876-projects are active. rc.14 was removed by the deploy script.
- The Run is imprun_01a241521ac47514a3430812ecf50b6c. Its PR is https://github.com/raheemja/876-projects/pull/16.
- The Issue is PROJ-323 ("Merged pull requests leave their Issues and Goals open"). Its Goal is reliable-delivery-close-out in the PROJ project.
- The worktree /root/wt/close-on-merge and local branch fix/close-issues-on-merge are removed. hostbox clones and temp files of ours are removed.
- The installed wrappers /root/.local/bin/876-projects-mcp and /root/.local/bin/eight76 are now the merged versions. The MCP server starts with a bare PATH.

## Steps

1. Check the 876 Projects MCP tools are available (projects_context). If they are not, stop and report: the owner must run /mcp to reconnect. Do not work around it.
2. Read PROJ-323 and the Goal reliable-delivery-close-out. Set PROJ-323 to done with a comment that names PR #16 and tag v0.1.0-rc.15.
3. Close the Goal when no Issue in it is still open. Say which Issues remain open, if any, and why.
4. Run `eight76 run finalize --run imprun_01a241521ac47514a3430812ecf50b6c --pr https://github.com/raheemja/876-projects/pull/16` again. Read the step results. Record any step that still fails and why, in the Run's end summary.
5. Remove the plan folder plans/close-issues-on-merge/ only after finalize shows the Run completed, using `plan.reconcile` with dryRun first. Keep it if finalize does not show completed.
6. End the Run's own session with projects_session end: outcome, summary and changed paths.
7. Check `eight76 fleet board` shows nothing of this Run. Stop anything you started. Run `fleet-reap` and report its output.
8. Commit the plan folder cleanup only if step 5 ran, on a new branch, after reading the diff in full. Do not commit to main directly.

## Report

Write plans/close-issues-on-merge/reports/02-finish-up.md, under 300 words: each step done, not done or blocked, with the command and result. Name the open Issues, if any.

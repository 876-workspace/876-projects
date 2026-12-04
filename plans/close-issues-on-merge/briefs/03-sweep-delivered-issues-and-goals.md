# Close delivered Issues and Goals across all projects

Issue: PROJ-323
Working directory: /root/wt/close-on-merge. Make no code or file changes except your report. Do not commit.
Write your report to `plans/close-issues-on-merge/reports/03-sweep-delivered-issues-and-goals.md`.

## Objective

Every Issue whose work is merged to main is Done, and every Goal whose Issues are all Done or Canceled is
completed. Nothing that still has work left is closed.

## Scope

All projects in 876 Projects (`projects_read resource project action list`). Issues in status `backlog`,
`todo`, `in-progress` or `in-review`, and Goals with status `open`.

## Evidence that an Issue is delivered

Close an Issue only with at least one of these:

1. A merged pull request in `raheemja/876` or `raheemja/876-projects` whose title, body or branch names the
   key and says it delivers it. Search: `gh pr list -R <repo> --state merged --search "<KEY>" --json
   number,title,body,headRefName,mergedAt`. A PR that lists the key under "remaining", "deferred",
   "follow-up", "out of scope" or "not done" is not evidence.
2. A commit on `origin/main` naming the key as delivered (`git -C /root/projects/876 log origin/main
   --grep "<KEY>"`, same for `/root/projects/876-projects`), and the Issue's acceptance criteria match
   what the commit describes.

When evidence is partial or unclear, leave the Issue open and list it in the report with the reason.

## Requirements

1. For each delivered Issue: `projects_write resource issue action update` with `status: "done"`, then
   `issue_comment create` with one line naming the PR or commit ("Delivered by raheemja/876 #631, merged
   2026-09-20. Closed by the PROJ-323 sweep.").
2. Skip Issues that another orchestrator is working on now: run `eight76 fleet board` first and do not touch
   Issues listed under `claim`, `orchestrator` or `running`, or Issues of a Goal whose umbrella Issue is
   claimed. List them in the report as skipped.
3. Never reopen, cancel or edit Issues other than the status change and comment. Never change Canceled
   Issues.
4. Goals: after the Issue pass, for each open Goal (`projects_read resource goal action get` with `goal`)
   whose member Issues are all Done or Canceled, complete it with `projects_write resource goal action update`
   (use `projects_describe` for the field). Leave empty Goals open and list them.
5. Work in batches; the record API accepts up to 25 items per write.

## Report

Tables: Issues closed (key, title, evidence), Issues left open with partial evidence (key, reason), Issues
skipped as claimed, Goals completed, Goals left open with the count of open Issues, and empty Goals.

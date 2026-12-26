Build Phases 2 to 16 of the plan "Console interface standard in Projects" in the repository 876-workspace/876-projects. Everything you need is on the branch feature/console-interface-standard, in the folder plans/console-interface-standard.

HOW TO WORK
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Work from Git only. You have no access to 876 Projects. Follow the "Cloud agents" section of briefs/00-worker-rules.md.
- Do not use a signed-in browser. Screenshots come from a script, on pages that need no sign-in.
- Work straight through the phases. Do not stop to post progress or to ask whether to continue. Give one report at the end.
- If something is unclear, read the code, choose the most reasonable option, and write it under Deviations in the phase's report. If a phase is blocked, write down why and go on with the next one that does not depend on it.
- Never merge a pull request, never push to main, never deploy, and never run anything against a live database.

FIRST, CHECK YOUR ACCESS
The plan copies files from a second, private repository: 876-workspace/876, commit d270cc5ed4d30469d9dea78b48726002ac75127b. Clone it beside this one with enough history to include commit e846551a3, set CONSOLE_REPO to that folder, and run:
  git -C "$CONSOLE_REPO" show d270cc5ed:apps/console/src/design-system/theme/looks.css | head -5
  git -C "$CONSOLE_REPO" cat-file -t e846551a3
If either fails, stop and tell me. Do not rebuild Console files from memory. Read that repository only; never push to it. It is private and 876-projects is public, so copy only the files the Briefs name.

READ FIRST
1. AGENTS.md, for the code and testing rules
2. plans/console-interface-standard/plan.md
3. every file in plans/console-interface-standard/decisions
4. plans/console-interface-standard/briefs/00-worker-rules.md
5. plans/console-interface-standard/runbook.md, for branch names and release notes
Read each Brief in full when you start its phase. A Brief wins over your own idea of the design. The code on the branch wins over a Brief when a fact in the Brief is wrong: correct for it and note it in the report.

ORDER
2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16.
Phase 1 is finished and merged. Phase 2 is started: read "Already done" at the top of its Brief, and build the rest. Phases 4 and 5 need 2 and 3. Phase 6 needs 4 and 5. Phases 7, 8, 9 and 11 need 6. Phase 10 needs 7, 8 and 9. Phase 13 needs 10. Phases 12, 14 and 15 need 2. Phase 16 needs all of them.
Phase 17 is not yours.

FOR EACH PHASE
1. Create the branch named in runbook.md from origin/feature/console-interface-standard. If a phase it needs is not merged yet, start from that phase's branch and merge in the others it needs.
2. Merge origin/feature/console-interface-standard and origin/main into it, now and again before the pull request. Other people are changing the shell, loading and agent code. Keep their changes.
3. Do the Brief's "Check first" steps, then build everything in the Brief. Leave no stubs, no compatibility code and no version fields. Delete what the Brief says to delete.
4. Run the tests you changed, the existing tests beside the files you changed, the typecheck of each package you touched and ESLint. Fix what fails. If a test already fails on main, report its name and leave its expectation alone.
5. Read your own full diff once, looking for what is wrong with it. Check permissions at the API, whether any filter can reach another project or organization, and what happens when a request fails.
6. Write the report named in the Brief. List each check as a command with the result you saw. Write "Not run" and the reason for any you could not run.
7. Set the phase's row in runbook.md to "In review".
8. Push, and open a pull request into feature/console-interface-standard.

PULL REQUESTS
- Title: a conventional commit in plain words without Issue keys, for example "feat(web): Console colours, sidebar and table look".
- Body: "## Summary", then "## Verification" with a table of checks, then "## Notes" for limitations, migrations and screenshots.
- End the Summary with these two lines, using that phase's key from the table in plan.md:
  Issues: PROJ-0000
  Plan: plans/console-interface-standard, Phase N
  For Phase 13 list PROJ-863, PROJ-862 and PROJ-869.
- No AI attribution in commits or pull requests. A check in the repository rejects it.

TAKE CARE
- Phase 2 finishes the look, and Phase 6 sets the pattern for every other list. Put full screenshots in those pull requests, in light and dark, on desktop and phone.
- Phase 3 adds a table and a script that copies stored views. The script defaults to a dry run and never deletes. Test it on fixtures only. The migration must work on an empty database and on one with data.
- A list must never fall back to unfiltered results.
- Never print or commit a token, a key or an account name.

AT THE END
Reply with one table: phase, pull request link, checks passed, checks not run, and anything I have to decide. Below it, list each defect you noticed outside your phases, with the file and line.

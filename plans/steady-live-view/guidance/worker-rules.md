# Rules for every phase

These hold for both plans: `plans/steady-live-view` and `plans/console-look-changes`.

- Work from Git only, on the branch of your row in `duet-tasks.md`. Do not report to 876 Projects and do not ask for a key. Skip every hook or repository rule that asks for a session, an Issue or a handoff there.
- This repository is public. Never write a server name, address, account, usage figure, key, or personal data into a file, commit or pull request. Use made-up data in tests and pictures.
- Read the plan, your Brief, the Decisions it names, and the matching rows of `.agents/rules/api/index.md`, `code/index.md` and `frontend/index.md`. Read the guide in `node_modules/next/dist/docs/` before you change Next.js code.
- Confirm the cause in the code before you change it. The Briefs were written on 2027-01-01. Search for names, not lines. If the cause is another one, follow the code and say so.
- The project is before launch: no adapters, aliases, version fields or compatibility code. Delete what you replace.
- Stay in the Scope. If you need another file, make the smallest change and name it in the report.
- Rights never get wider. No session may write to the session of another.
- Tests: only those that catch a realistic mistake. Run them on the old code once and see them fail.
- Pull request: into `feature/live-view-and-console-look`, title as a Conventional Commit without an Issue key, body with `## Summary` and `## Verification`. The Summary ends with `Issues: <keys>` and the plan's folder. No AI attribution anywhere.
- Finish with `reports/<brief file name>` in the folder of your plan: summary, cause, changes, your own decisions, each check with its real result, what was not run, known limitations.

## What you draw

- Look at every screen you change, at 390 and 1280 pixels, in light and dark, with long and short text, before you mark the pull request ready. Put the pictures in the pull request, with made-up data.
- Look for: text that wraps alone, overlaps or is cut; the same fact twice; a control larger than its importance; uneven gaps; icons or numbers off the line of their text. Repair them yourself.
- No badges, tiles or colours for decoration. Green, amber and red mean status. Movement means that something changed, and it stops with reduced motion.
- Plain words, sentence case, no explaining paragraphs under headings.

## Defects and gaps you notice

Write down every defect and gap you notice in any code you read, also when it is unrelated or old, in `findings/<brief file name>` of your plan. For each: `file:line`; what is wrong and who notices it; what should happen; if you ran it or only read it; how sure you are. Look for a check elsewhere first. Write "Not confirmed" when you cannot settle it. Do not repair it. Urgent ones (security, wrong money, lost data) also go to the top of the pull request. Write "None" when you saw none.

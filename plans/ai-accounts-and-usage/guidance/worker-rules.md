# Rules for every phase

- Work from Git only, on the branch of your row in `duet-tasks.md`. Do not report to 876 Projects and do not ask for a key. Skip every hook or repository rule that asks for a session, an Issue, a handoff or a fleet check there.
- Never write a real email address, account id, server name, usage figure, key or token into a file, commit, test, picture or pull request. Use made-up data, such as `reader@example.com`.
- Read `plan.md`, your Brief, the Decisions it names, and the matching rows of `.agents/rules/api/index.md`, `code/index.md` and `frontend/index.md`. Read the guide in `node_modules/next/dist/docs/` before you change Next.js code.
- The Briefs were written on 2027-01-01 from `main` at `7f5148f6c`. Search for names, not line numbers. When the code is different, follow the code and say so.
- Read the provider's own page on the day you write its reader, and put the address and the date in the registry. A Brief gives you a start and not the truth about an answer.
- The project is before launch: no adapters, aliases, version fields or compatibility code. Delete what you replace. Migrations are allowed to drop columns after they moved the data.
- A new migration has a later timestamp than every other one on the integration branch.
- Stay in the Scope. If you need another file, make the smallest change and name it in the report.
- Rights never get wider. A person never sees the private account, the money or the full address of someone else. Check it at the API, also for agents and service keys.
- A missing value never becomes 0. A failed read never removes the last good one.
- Tests: only those that catch a realistic mistake. For a bug, run the test on the old code once and see it fail. Use no network in a test.
- Pull request: into `feature/ai-accounts-and-usage`, title as a Conventional Commit without an Issue key, body with `## Summary` and `## Verification`. The Summary ends with `Issues: <keys>` and `Plan: plans/ai-accounts-and-usage, Phase N`. No AI attribution anywhere.
- Finish with `reports/<brief file name>`: Summary, Changes, Changed files, Verification with real results, Deviations, Known limitations, Proposals, Defects noticed.

## Readers

- Never open a file with tokens, never print a key, never send or log a raw answer, and never start a paid model request.
- One request per read, a time limit of 10 seconds for an address, `Retry-After` respected.
- A reader calls only the addresses in its registry entry. A test lists them.
- Keep the licence note when you port code from CodexBar or tokscale (both MIT).

## What you draw

- Look at every screen you change, at 390 and 1280 pixels, in light and dark, with no account, one, and fifteen, with long names, before you mark the pull request ready. Put the pictures in the pull request, with made-up data.
- Look for: text that wraps alone, overlaps or is cut; the same fact twice; uneven gaps; numbers off the line of their text. Repair them yourself.
- Use the existing design components. No badges, tiles or colours for decoration. Green, amber and red mean status, and a word says the same.
- Plain words, sentence case, no explaining paragraphs under headings.
- Another plan changes the look of lists and the sidebar at the same time (`plans/console-look-changes`). Do not restyle shared components. Merge `origin/main` before you draw.

## Defects and gaps you notice

Write down every defect and every gap you notice in any code you read, also when it has nothing to do with your phase and was there long before your change.

- **What counts:** bugs, missing checks of rights, wrong error handling, lost data, race conditions, secrets or personal data in the wrong place, slow or repeated queries, missing tests, wrong documentation, and features that are half built or miss a part. Most of this code was written by AI, so expect some. A comment that calls a gap intended is not proof: write the gap down unless a Decision in the repository confirms it.
- **Where:** `plans/ai-accounts-and-usage/findings/<brief file name>` on your own branch. Write each one when you see it, not at the end, and push it with your next commit.
- **For each one:** `file:line`; what is wrong and who notices it; what should happen; whether you ran it or only read it; how sure you are. Look at the code around it for a check elsewhere first. If you cannot settle it, write "Not confirmed" and what would settle it. Never present a guess as a fact.
- **Do not repair them.** Repair only what your own change caused or what your phase needs. Do not search code your phase does not touch.
- **Urgent ones** (security, wrong money, lost data) also go to the top of the pull request at once. Never paste a real key, token or personal data.
- Write "None" when you saw none by the end.

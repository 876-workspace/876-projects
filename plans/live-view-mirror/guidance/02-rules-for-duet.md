# Rules for Duet

These rules replace the ones in `01-worker-rules.md` where they differ. Everything else there holds too.

- Work from Git only. You have no access to 876 Projects or to the machines. Skip every instruction about sessions, `projects_context`, `eight76`, plan imports and fleet checks. The lead keeps the records.
- You commit, push and open the pull request of each phase yourself. Never merge, never push to `main` or to the integration branch, and never deploy.
- Where a Brief asks for a run on hz-main, powerhouse or with a real agent tool, build it and test it with the fixtures. Write "Not run: needs a machine" in the report. The lead does those runs.
- Run test suites and typechecks directly, without `eight76 heavy`.
- Use a PostgreSQL of your own environment. If there is none, say which tests did not run.
- No attribution to an AI in commits or pull requests. A check in the repository refuses it.

## Defects and gaps you notice

Write down every defect and every gap you notice in any code you read, also when it has nothing to do with your phase and was there long before your change.

- **What counts:** bugs, missing checks of rights, wrong error handling, lost data, race conditions, secrets or personal data in the wrong place, slow or repeated queries, missing tests, wrong documentation, and features that are half built or miss a part. Most of this code was written by AI, so expect some. A comment that calls a gap intended is not proof: write the gap down unless a Decision in the repository confirms it.
- **Where:** `plans/live-view-mirror/findings/<brief file name>` on your own branch. Write each one when you see it, and push it with your next commit.
- **For each one:** `file:line`; what is wrong and who notices it; what should happen; whether you ran it or only read it; how sure you are. Look at the code around it for a check elsewhere first. If you cannot settle it, write "Not confirmed" and what would settle it. Never present a guess as a fact.
- **Do not repair them.** Repair only what your own change caused or what your phase needs.
- **Urgent ones** (security, wrong money, lost data) also go to the top of the pull request at once. Never paste a real key, token or personal data.
- Write "None" when you saw none by the end.

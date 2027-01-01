# Runbook

## Roles

- **Claude Duet** writes Phases 1 to 24 in its cloud session, from this folder. It does not use 876 Projects, does not delegate, and does not merge.
- **The orchestrator** reviews and merges each pull request, updates 876 Projects, releases, and does Phase 25.

## Needed before the start

1. Pull request 720 (`feature/dependable-agent-work`) is merged into `main`. It changes `cli/src/daemon/accounts.ts` and the schema, and its last migration is `20270101130000`.
2. Duet gets `duet-prompt.txt`. It may be pasted into a chat that already has other tasks. Two plans then share its credit.

## Status

| Phase | Pull request | Status |
| --- | --- | --- |
| 1, 2, 3, 8 | | Ready to start after pull request 720 |
| 4 to 7, 9 to 24 | | Waiting, see `guidance/duet-tasks.md` |
| 25 | | After the release |

## Review of each phase

1. Compare the pull request with the Brief, point by point. Read the whole diff for money, access, keys, identity and migrations.
2. Have a model of another provider than Claude review the newest commit. Ask closed questions: can a reading reach the wrong account, can another person see an address, an amount or a private reading, can a key leave the machine, is a missing value ever 0, what happens when two machines do this at once.
3. Run the test files of the Brief and the typecheck of the touched packages. For a migration, run it on a copy with a row of each kind.
4. Check each row of `findings/` in the code, search for an existing Issue, and file the confirmed ones.
5. Merge, move the phase's Issues to Done, import the report, and update the table above.
6. Show the owner the pictures of Phases 9, 20 and 21 before their merge.

## Release

Two releases at most: Phases 1 and 2 go out with the next release of the repository, whoever does it. Everything else goes out once.

1. Ask the other orchestrators who releases `876-projects`.
2. Read the consumer terms of xAI in a browser, and write the date and result into the registry. If they forbid this use, stop the reader with the switch of Phase 24 and tell the owner.
3. Merge `main` into the integration branch and run every check in the plan's Verification.
4. Back up the database. Apply the migrations and deploy the API before the tools: an old daemon keeps working against the new API until Phase 5's address is gone, so keep the gap short.
5. Merge to `main`, rebuild the tools on each machine, deploy the web app.
6. On each machine run `eight76 accounts privacy --level 3`, as the owner asked for their own machines.
7. Compare `eight76 usage` with the figures from before, account by account, and then work through "After the release" in the plan.
8. Remove what the repairs leave behind: the account without a name, folders that point to a missing account, and accounts that no folder has. Look at each before you delete it, and ask the owner about one that has a subscription.

## Resume

1. Read the table above, `guidance/duet-tasks.md` and the open pull requests.
2. Review the oldest one that is ready.
3. When Duet stopped, send it: "Read the task list again and go on with what is open."

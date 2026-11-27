# Runbook

Orchestrator: one session on hz-main. Workers edit and report; the orchestrator reviews, tests, commits and opens pull requests. Research authorization is recorded on PROJ-132; implementation needs the owner's go-ahead and a new authorization record.

| Phase | Needs | Worker | Where | Status |
|---|---|---|---|---|
| Research | — | Gemini Neon ×4 (agy, agy2, agy3) | hz-main | all four reports applied |
| 1 Workers | — | claude-sonnet (high) | hz-main | reviewed; committed; live checks pending |
| 2 Docs publishing | — | neon xhigh (agy) | hz-main | committed |
| DB 1 Rules and IDs | — | claude-sonnet (high) | hz-main | committed |
| DB 2 Census | — | neon xhigh | hz-main | done; owner answers pending |
| 3 Data model | DB 1 | neon xhigh | hz-main | committed; fixes in fix-01-03 next |
| 4 Decisions and glossary | 3 | neon xhigh, agy Sonnet | hz-main | committed b4e8480f after four reviews |
| 5 One Brief | 3 | neon xhigh, agy Sonnet | hz-main | committed b4e8480f after four reviews |
| 6 Module pages | 3 | agy1 Neon, then Sonnet medium | hz-main | committed; browser check and History releases not done |
| 9 Contract words | — | neon xhigh (agy3) | foxy-boxy, c582cd0c1 | customers done; 8 resources and full typecheck left |
| INV-218 to 222 | — | neon xhigh (agy3) | foxy-boxy, fix/invoice-survey-defects | agy3 quota ended; relaunch timer 06:32 UTC on foxy-boxy |
| DB 3 | 3 | agy2 Sonnet, agy3 Neon | hz-main | committed 3464c730, units 6404bb4f |
| DB 4, 5 | DB 3 | Neon xhigh | one at a time | next schema lane after the Phase 11 review |
| 7 Quotes and invoices | 6 | agy1 Neon | hz-main, 876 `feature/invoice-agreed-rules` | step A committed 55ba9378; round 1 agreed (c4547cb4); step B running; rounds 2 to 5 next, five a day |
| 8 Daily review | 6 | agy1 Neon, agy1 Neon review | hz-main | committed b3e44d9f, review fixes 1658b4bb; browser check and API typecheck owed |
| 10 References | 2, 9 | claude-sonnet, agy neon | — | not started |
| 11 People | 3 | agy2 Sonnet, agy2 and agy3 Neon | hz-main | committed 5f507359; review running on agy3; CORE-1 and CORE-2 block Cloud signup |
| 12 Remaining books | 7, 8 | agy neon, claude-sonnet | — | not started |
| DB 6 Retention, archive | DB 5, Neon | claude-sonnet (high) | — | not started |
| 13 Docs, deploy, finalize | all | agy neon, orchestrator | — | not started |

Per phase: check `df -h /`, memory and `fleet-reap`; launch through 876; read the report; read the diff; run the Brief's checks; commit explicit paths; update this table; import the folder. Owner instruction 2026-11-24: Sonnet sub-agents at high and Neon xhigh; Codex and the other Claude accounts are out; work in the main 876-projects worktree on disjoint paths. Never more than one schema worker. One deployment in Phase 13, plus the Phase 2 and Phase 8 deployments only if the owner asks for them earlier.

## Projects Issue fixes (owner, 2026-11-24: fix Issues as they are filed; spend little Claude usage)

Neon xhigh fixes by default; Sonnet only for security, tenancy or the daemon. One batch per free agy account, reviewed and committed by the orchestrator.

| Batch | Issues | Status |
|---|---|---|
| Phase 1 | 111, 112, 113, 114, 128, 131, 136, 138, 159 | committed |
| Phase 2 | 130, 135, 137 | committed |
| A | 97, 125, 126 | committed |
| B, after Phase 2 (owns mcp/src) | 158, 120, 161 | finished; review with Phase 3 |
| C, after Phase 1 (owns the daemon and CLI) | 107, 108, 109, 115, 116, 117, 118, 160 | committed; PROJ-107 server part still open |
| Check and close | 4, 59, 88, 98, 101, 124 | queued |
| Omitted by the owner: fleet, quota, resources | 1, 105, 119, 129 | not in this work |
| Other sessions' branches | 100, 103 | check before touching |

## Handoff (2026-11-24): read this first

**Owner:** "Your usage is finishing too fast. All approved." Claude usage is nearly out. From now on:
- No new Claude or Sonnet workers. Neon xhigh implements every remaining phase; a second Neon on another account reviews the diff (security, tenancy, deleted tests, scope) and fixes; the orchestrator reads only the review, runs the checks and commits.
- One worker per agy account, at most three on hz-main and one on foxy-boxy. One schema worker at a time.
- Wake only when a worker ends. No progress polling, no long reports.
- The census recommendations in the last summary are approved: remove custom modules and dashboard widgets, docs teamspaces, plan exhibits, the 14 dead tables and logs, and the Community time, finance and client-portal copies; merge Goal and Project custom fields into Issue custom fields; keep the rest, including GitHub, webhooks, templates and calendar. Importers and agent transcripts stay until asked. "Unless you use them" items: check for rows and recent use first.
- Not covered: push, pull request, deployment and production migrations. Ask once, at the end.

**State**
- 876-projects, `feature/software-understanding`: 4ad1e596 (database phase 1), 5ed284fb (phases 1 and 2, census), 5cec5894 (batch A). Uncommitted: Phase 3 (Sonnet, running), batch B (finished; rerun its mcp suites after Phase 3), batch C (running on cli).
- 876 on foxy-boxy: `feature/contract-words` c582cd0c1; `fix/invoice-survey-defects` on top (running). Neither is pushed. Full Billing typecheck still to run on hz-main.
- foxy-boxy agy2 and agy3 cannot reach 876 until PROJ-160 is live: put the Brief in the checkout and use `eight76 run <profile> --name x --cwd … -- "Read <file>"`.
- Sub-agents share the MCP connection until PROJ-158 is live: give them no MCP calls.
- 252 API type errors predate the branch (PROJ-162).

**Order:** commit Phase 3 with B, then C → phases 5 and 4 → 6 → database 3 → 11 → 8 → 7 (owner questions, at most five a day) → database 4, 5 → 10 → remaining Phase 9 resources on foxy-boxy throughout → 12 → database 6 when Neon opens → 13.

## Projects first (owner, 25 November 2026)
All quota goes to this plan's work in 876-projects: finish and accept Phases 4 and 5, database phase 1, then `references/launch/fix-01-03-sonnet.md`, then Phase 6. Parked, do not launch: Phase 9 (resume when Phase 10 needs it) and the Invoice fixes (INV work, not this plan; they must be split from Phase 9 onto their own branch). Both are uncommitted on foxy-boxy `/root/projects/876`, branch `fix/billing-audit`, with a cherry-pick of 2dace32ff in progress; backup `/root/backups/876-billing-parked*` on hz-main; open findings in `reports/audit/review-billing-behaviour.md`.

## Issues filed during implementation (owner, 25 November: file as found; fix in a phase where they fit, else one agy batch after Phase 12)
| Issue | Title | Where it is fixed |
|---|---|---|
| PROJ-164 | Orchestrators can start a session with an MCP build older than the API | batch after Phase 12 (daemon and MCP) |
| PROJ-165 | Daemon delegation tests pass reliably under load | batch after Phase 12 |
| PROJ-166 | Project manifest names the organization the API uses | Phases 1 to 3 fixes, with PROJ-137 |
| PROJ-167 | Daemon registers workers as observers without invalid-request errors | batch after Phase 12 |
| PROJ-168 | Workers show readable names, their harness and a live todo list in the live view | committed 75b16766 on `fix/proj-168-worker-names-todos` (not pushed); installed in `/root/wt/agent-tools-main`; agy hooks updated; daemon restart deferred: it observes another session (agex_0e68f2c4…); harness recording applies at its next restart 
| (plan finding) | `isPlanCompleted` treats any completed Run as a finished Plan | fixed in the Phases 4 and 5 third round |

## State, 25 November about 10:00 UTC (orchestrator: claude on hz-main, after claude2 ran out)
- Committed, not pushed: b4e8480f Phases 4 and 5 (four review rounds); 462579aa Phases 1 to 3 fixes (one agy Neon review, its 22 findings fixed by Sonnet medium). Owed: a second independent review of 462579aa (references/launch/review-01-03.md, point it at the commit) on agy Gemini after the reset.
- Quota: agy Gemini weekly 1-5% on all three accounts until Mon 30 Nov ~20:00 UTC; agy Claude spent (agy1 to 28 Nov, agy2 to 2 Dec, agy3 low). Owner allows the orchestrator's own Sonnet medium sub-agents when agy is out (no MCP calls, no commits).
- Owner decisions to raise once at the end: the English framing string at cli/src/daemon/delegations.ts:506 needs a guidance-seed text; confirm hosted identity accepts the web accessToken in verifySessionToken and resolves sessions by user and organization (local identity is single-organization); delete or wire migrateBusinessRulePagesToStatements; plan import under a 'human' policy creates unverified callers' Decisions as proposed.
- Phase 11 route list: reports/fix-01-03-report.md (item 2) plus software.obligation-routes.ts.
- End-of-plan batch adds: the four Phase 4-5 nits in reports/review-04-05-4-report.md; Prettier noise in knowledge.integration.test.ts; API typecheck 245 (was 242).
- Next: Phase 6 (briefs/06-module-pages.md).

## State, 25 November about 18:45 UTC (orchestrator: claude on hz-main, session agex_b5410a42ce6348129f7055ba1b20e406)
- Agent tools rebuilt from clean origin/main in `/root/wt/agent-tools-main` and installed there; the feature-branch MCP build could not parse the deployed API's session start. Rebuild there after main moves, never from this branch.
- Running: Phase 6 on agy1 Neon xhigh (`references/launch/06-launch.md`); second review of 462579aa on agy2 Neon xhigh (`references/launch/review-01-03-2.md`). On agy quota, Sonnet medium takes over.
- `/root/projects/876-projects-fix` (fix/phase5-session-regression, October) and `/root/wt/proj100-catalog`, `/root/wt-proj103`, `/root/wt-presence` belong to other sessions; not touched.
- 25 Nov ~19:05 UTC: agy2 and agy3 Gemini quota ended (resets ~30 Nov 20:00 UTC); the second 462579aa review wrote nothing and stays owed. PROJ-168 relaunched on agy3 Sonnet (agex_452d1ee2…). Phase 6 continues on agy1 Neon xhigh.
- 25 Nov ~19:20 UTC: agy1 Neon stopped on quota mid item 0 of Phase 6 (12 files changed, no report); continuation note `references/launch/06-continue.md`. agy1 Sonnet exhausted to 28 Nov 11:00, claude2 to 26 Nov 23:59, agy2/agy3 Gemini to ~30 Nov. Only agy2 Sonnet has quota: PROJ-168 runs there now (agex_ecfdf088…), then Phase 6 continues there.
- 25 Nov ~19:40 UTC: agy2 Sonnet stopped on quota during PROJ-168 (19 files changed plus `cli/src/daemon/run-title.ts`, uncommitted in `/root/wt/proj168`, no report). No agy or claude2 quota left. Next lanes: claude2 Sonnet after 26 Nov 23:59 UTC, agy1 Sonnet after 28 Nov 11:00, Gemini ~30 Nov. Resume order: PROJ-168 (finish and report from its diff), Phase 6 (`06-continue.md`), second 462579aa review.
- Phase 6 committed (Sonnet medium after agy1 Neon stopped). End-of-plan nits: "Report a problem" creates the Issue before updating the rule, so a failed update leaves an orphan Issue; releases in History need a release-to-entity link; browser check at 390/1440 px not run.

## State, 26 November about 19:20 UTC (orchestrator: claude on hz-main, session agex_946e27062cfb49ac9389083e0fd6cf99)
- Quota probed live on both machines at 18:50 UTC: Gemini Neon xhigh works on agy1, agy2 and agy3; agy Sonnet medium only on agy2 (agy1 back 28 Nov 11:00, agy3 about 1 Dec). foxy-boxy agy4 is not signed in. The usage ledger was stale and refused every launch: PROJ-169 filed (owner: recorded quota must never refuse). The orchestrator's partial fix is on `/root/wt/agent-tools-main` branch `fix/proj-169-quota-hint`, built and installed there; the daemon was restarted on it.
- Test containers on 55444 and 55438 had stopped (host restart); started again.
- Database phase 3 was found uncommitted and almost finished (an agy Opus continuation at 07:10 wrote only its note). Running now: agy2 Sonnet `db3f` (`plans/projects-database-foundations/briefs/03-finish.md`), agy1 Neon `p08` (`references/launch/08-launch.md`, no schema changes), agy3 Neon `f169` (`references/launch/fix-proj-169.md`).
- Next: review each diff; fixes go back to a worker. Then the 462579aa review (agy3), Phase 11 after database 3 is committed, then 7.

## Remaining order (26 November, about 23:50 UTC; owner: "Don't lose sight of this current implementation")
1. Phase 11 review (agy3, running): fix, commit.
2. Phase 7: step B (agy1, running) commits on the 876 branch; then rounds 2 to 5 of `research/07-owner-questions.md`, five a day, each followed by its tests; then load the book into Projects under the owner's sign-in; walkthrough (item 7).
3. Database phases 4 and 5 (one schema worker at a time), folding in PROJ-170 and the 158-line migration drift.
4. Phase 9 remaining resources: unpark from foxy-boxy `fix/billing-audit` (split contract words from the Invoice fixes onto `feature/contract-words`), then Phase 10 references.
5. Phase 12 remaining books (needs 7 and 8).
6. Before merge: PROJ-171, 172, 174; browser checks for Phases 6, 8 and 11; owed API typecheck.
7. Before the merge: a whole-branch quality review of `feature/software-understanding` against main (`.agents/skills/thermo-nuclear-code-quality-review`), and its fixes.
8. Database phase 6 when Neon opens; Phase 13 (docs, one deploy, finalize). Push, merge and deploy: approved by the owner on 26 November (push completed work now; merge and deploy when done).
Side lanes only when an account would otherwise idle: PROJ-173 parked after two agy2 attempts ended without a report (its 274-line partial work is `references/proj173-wip.patch`, against main e4db9a73; unreviewed); then PROJ-164, 165, 167. Agent tools are built from `/root/wt/agent-tools-main` on detached origin/main.

## Stop (owner, 27 November about 12:30 UTC): "no cleanup, finish up then stop, no more of this"
Finish only what was running: database phase 4 review (agy1), Phase 9 review and finish (agy3, committed on 876 `feature/contract-words`), PROJ-164/165/167 (agy2, `/root/wt/proj164`). INV-223/224 review fixes committed a9e5d07fb on `feature/invoice-agreed-rules`. Not started and dropped: database phases 5 and 6, Phase 7 rounds 2 to 5, Phases 10, 12, 13, the whole-branch review.

## Review order (owner, 27 November: no unreviewed or low-quality code)
Worker finishes; an independent reviewer on another account reviews the uncommitted diff (security, tenancy, deleted tests, scope, code quality) and fixes; the orchestrator reads the findings and the security, tenancy, money and migration parts of the diff and runs the checks itself; only then commit and push. Phases 8 and 11 were committed before their reviews; 8 is now reviewed and fixed, 11's review is running and its fixes land before anything else is pushed.

## Scope cut and restart (owner, 27 November about 22:30 UTC)
Owner: "I'll go with your recommendations ... we'll leave the rest as a follow-up." The point of this work: the owner opens a module in Projects (first test: credit notes) and reads what it does, which rules are agreed, what is proven, and why (the decision). Everything below serves that.

**In this plan (finish, then merge #177):**
- Phases 2, 3, 4, 6 (docs, data model, decisions and glossary, module pages): focused review and browser check before merge.
- PROJ-177 decisions numbered once per project, PROJ-176 rules, settings and pages show their decision (lane B, Codex gpt-6.2-sol high, this tree). PROJ-178 (renumber every ADR and plan decision) follows 177.
- Credit notes book (PROJ-150 pilot, lane D, agy3 Neon high): `research/12-credit-notes-seed.json` and `12-credit-notes-book.md`, then loaded into Projects after deploy.
- Invoice fixes INV-218 to 222 (lane A, Codex, 876 branch `fix/invoice-credit-notes-and-approvals` from origin/main; the parked patch no longer applies cleanly).
- eight76 fixes (lane C, agy2 Neon high, `/root/wt/proj164` on `fix/proj-164-165-167`, separate PR to main): PROJ-164, 165, 167 review and finish, PROJ-179, PROJ-183.
- Already built and kept as is: phases 1, 5, 8, 11, database 1 to 3.

**Out of this plan (follow-ups, Issues stay open):** Phase 7 rounds 2 to 5, Phase 10 references, Phase 12 books for other modules, database phases 4 (branch `wip/db4-types-constraints`), 5 and 6, PROJ-173.

**Closed as merged:** INV-223, INV-224 (876 #1049); PROJ-168, 169 (#175); PROJ-180, 181 (#176).

**Quota at restart:** agy Claude (Sonnet) exhausted on all agy accounts until about 2 December; Gemini Neon on agy2 and agy3; Codex gpt-6.2-sol available.

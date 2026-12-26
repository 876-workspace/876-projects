# Leaner agent calls

Project: PROJ
Issue: PROJ-1356
Goal: Fewer and shorter 876 calls for agents

## Summary

An agent pays for every character that 876 returns and for every attempt that fails. This plan removes data that is repeated or was not asked for, makes an error show the call that works, and lets one call do work that belongs together.

It also makes orchestrators better informed with less text. They are told by themselves which machines, accounts and models they can use now, and what changed. Subscriptions change all the time: promotions end, plans go up and down, new ones start. On 2026-12-25 all four Antigravity accounts were free, two were still shown as Pro, and orchestrators kept trying Gemini Neon, which none of them has. `agy` had reported the right models all along.

It is written for small models: each Brief names the file and line, the answer today, the answer wanted, the cases and the tests.

## Base

The plan starts from `feature/low-friction-agent-launches` at `67dc14717`, with its Phases 1 to 4 and 14 to 19, and not from `main`. That branch already has:

| Done there | Where |
| --- | --- |
| A write of one item answers in one line | `shortResult` in `mcp/src/gateway/write.ts` |
| A session start or update answers briefly | `shortSession` in `mcp/src/gateway/session.ts` |
| Inputs take a key or an id, and near names are suggested | `closestField` in `mcp/src/lenient.ts` |
| One record in a summary is at most 1,500 characters | `capRecord` in `mcp/src/gateway/projection.ts` |
| Time limits and a pause when 876 does not answer | `mcp/src/request-guard.ts` |

Its Phases 5 to 12 are still being written. Do not repeat Phase 10 (batch runs) or Phase 11 (plan import checks and finalize).

## Measured first

`research/01-size-of-todays-answers.md` has the full table, taken on 2026-12-25 from the installed build, which is `main`. The largest:

| Call | Text | Data |
| --- | --- | --- |
| `projects_context` | 6,734 | 29,537 |
| `projects_context` with `view: "detail"` | 11,221 | 51,852 |
| Read one Goal with 21 Issues | 1,459 | 20,183 |
| `projects_describe` without a resource | 9,776 | 14,860 |
| List of 10 Issues | 790 | 9,620 |
| One wrong filter name | 2,381 | 2,688 |

Claude Code showed the data, and not the text, to the agent for successful calls. So limits have to hold for the data.

## Decisions

- [Limits count the data and the text](decisions/D01-limits-count-the-data-and-the-text.md)
- [Children are counted and not included](decisions/D02-children-are-counted-and-not-included.md)
- [What 876 corrects by itself](decisions/D03-what-876-corrects-by-itself.md)
- [Steps are ordered and not one transaction](decisions/D04-steps-are-ordered-and-not-one-transaction.md)
- [Closing needs a confirmed merge](decisions/D05-closing-needs-a-confirmed-merge.md)
- [What an account reports beats what was entered](decisions/D06-what-an-account-reports-beats-what-was-entered.md)
- [The orchestrator is told and does not ask](decisions/D07-the-orchestrator-is-told-and-does-not-ask.md)

## Phases

| Phase | Name | Issues | Brief | Small model |
| --- | --- | --- | --- | --- |
| 1 | Size check | PROJ-1357 | briefs/01-size-check.md | Yes |
| 2 | Plans and models from the account | PROJ-1370, PROJ-1371 | briefs/02-plans-and-models-from-the-account.md | No |
| 3 | Context without repeats | PROJ-1358 | briefs/03-context-without-repeats.md | Yes, with a full review |
| 4 | Fleet changes at every check | PROJ-1372 | briefs/04-fleet-changes-at-every-check.md | No |
| 5 | Short reads | PROJ-1359, PROJ-1360, PROJ-1362 | briefs/05-short-reads.md | Yes |
| 6 | Corrected calls in error answers | PROJ-1364, PROJ-1361 | briefs/06-errors-that-show-the-call-that-works.md | Yes |
| 7 | Commit hook without node on the path | PROJ-1363 | briefs/07-commit-hook-without-node-on-the-path.md | Yes |
| 8 | Runs across an organization | PROJ-1367 | briefs/08-runs-across-an-organization.md | Yes, with a careful review of access |
| 9 | Steps in one call | PROJ-1366 | briefs/09-steps-in-one-call.md | No |
| 10 | Close delivered work | PROJ-1365 | briefs/10-close-delivered-work.md | No |
| 11 | Documentation page text | PROJ-1368 | briefs/11-documentation-page-text.md | In two parts |
| 11a | Read a documentation page | PROJ-1368 | briefs/11a-read-a-documentation-page.md | Yes |
| 11b | Documentation of two projects | PROJ-1368 | briefs/11b-documentation-of-two-projects.md | No |
| 12 | Guidance for the new calls | PROJ-1369 | briefs/12-guidance-for-the-new-calls.md | No |

The phases are divided between two groups that work at the same time:

| Group | Phases, in this order |
| --- | --- |
| Small model, launched by the orchestrator | 1 and 7, then 8, 11a, 5, 6 and 3 |
| Claude Duet, in the cloud | 2, 11b, 9, 10, 4 and 12 |

Phase 2 comes first in its group: wrong plans and models cause failed launches today. What needs what:

| Phase | Waits for | Why |
| --- | --- | --- |
| 3 | 1, 2 | It shows the plan and models that Phase 2 finds |
| 4 | 3 | Both change the context answer and the memory of what a session was told. They never run at the same time |
| 5, 6 | 1 | The size check |
| 9 | 6 | It uses the form of the errors |
| 10 | Phase 11 of the launches plan | The same finalize code |
| 11b | 11a | The same tool file |
| 12 | All others in the branch | It describes them |

## Limits to reach

| Answer | Limit in characters of data |
| --- | --- |
| `projects_context`, summary | 10,000 |
| `projects_context`, unchanged fleet | 6,000 |
| Fleet changes in any answer | 600 |
| `projects_session`, any action | 1,000 |
| One record, summary | 1,500, and 6,000 with everything inside it |
| List of 10 records | 4,000 |
| `projects_describe` without a resource | 6,000 |
| Any error | 600 |

## Risks

- **An agent may miss something that is no longer sent.** Each shortened answer says what was left out and the call that returns it.
- **Two plans change the same files.** Merge the launches branch into a phase's branch before its pull request.
- **Code may read the long answers.** Each Brief says to search for readers of a field before removing it.
- **Another plan rebuilds the same readings.** "One usage report format" (`feature/one-usage-report-format`) moves account readings into a new report. Phase 2 goes first, and that plan carries its fields over.
- **Closing work is hard to take back.** Phase 8 has a preview, needs a confirmed merge, and can be repeated without harm.

## Verification

- Each phase runs the test files its Brief names and the typecheck of the packages it touches.
- `pnpm --filter @876/projects-mcp check:sizes` passes with the limits above.
- After the release, the script in the research file runs again on the installed build, and the two tables are compared.

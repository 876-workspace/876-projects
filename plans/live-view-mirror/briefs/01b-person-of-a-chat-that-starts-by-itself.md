# Person of a chat that starts by itself

Issues: PROJ-1710. Parent: briefs/01-person-and-issue-of-a-session.md. Report: `reports/01b-person-of-a-chat-that-starts-by-itself.md`. Follow D02 in its present form.

## Objective

A chat without a parent gets a person at its start, and a session without one gets it with the first call that names one.

## Scope

- `apps/api/src/modules/agent-sessions`: `agent-session.owner.ts`, `agent-session.access.ts`, `agent-session.service.ts` and their tests

## Why

Phase 1 takes the person of a new session from a verified person, its parent or the token of a private machine. Our machines have no recorded owner, and one belongs to the organization. Every chat started by hooks would get no person and no rights.

## Requirements

1. `PersonProof` gets `statedUserId`: `getActorUserId(req, res)`, which accepts the header only with the first-party service credential and never from a delegated worker.
2. `personOfNewSession` uses it last: verified, parent, private machine, stated. A worker always gets the person of its parent, whatever is stated.
3. An accepted `start` or `update` of a session whose `personUserId` is null stores the proof's person, once, with `updateMany where personUserId null`. A stored person is never changed.
4. Before it is stored, the stated person must be an active member of the organization with access to Projects, as `resolvePersonFromDirectory` and the check after it read it. Otherwise nothing is stored. When Core does not answer, the session starts without a person and step 3 tries again later.

## Tests to write

| Case | Expected |
| --- | --- |
| Chat started by hooks with the service credential and a stated member | That person, and its updates are accepted |
| The same with somebody who is not a member | No person |
| Worker of member A, started with member B stated | A |
| Session without a person, then an update that names one; then one that names another | The first, and no change |
| Delegated worker that sends the header | Ignored |

## Verification

The tests of `agent-sessions`, `pnpm test:api:delivery-db` with PostgreSQL, and the typecheck of `apps/api`.

## Setup of this run

- Work in `/root/wt/PROJ-1710-person-of-a-chat` on hz-main. Its newest commit is a snapshot of Phase 1, which another worker is still testing on powerhouse. Do not change what Phase 1 does beyond this Brief.
- This machine has no PostgreSQL server. Write the database tests, do not run them, and list them as not run. The orchestrator runs them on powerhouse.
- Memory is small: one test file or one typecheck at a time, the typecheck through `eight76 heavy`.
- Read `plans/live-view-mirror/guidance/01-worker-rules.md` first. Do not commit, push, or start another agent.

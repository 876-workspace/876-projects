# Person of a chat that starts by itself

Issues: PROJ-1710. Brief: `briefs/01b-person-of-a-chat-that-starts-by-itself.md`. Base: `9b062122d` (snapshot of Phase 1). Nothing is committed.

## Summary

A chat without a parent now gets the stated member at its start. A session without a person gets one with the next accepted `start` or `update` that proves one. A stored person is not changed. The database tests are written and not run, and the whole-project typecheck did not finish on this machine.

## Cause

`PersonProof` knew only a verified person and the token of a private machine. Our machines have no recorded owner, so a chat started by hooks had nobody to take.

## Changes

All paths are under `apps/api/src`.

- `modules/agent-sessions/agent-session.owner.ts`: `PersonProof.statedUserId`. `personOfNewSession` uses it last and never when `hasParent` is true.
- `modules/agent-sessions/agent-session.access.ts`: `personProof` fills `statedUserId` from `getActorUserId`, only for an active member with access to Projects. When the directory does not answer, it is null and a warning is logged (`agent-session-stated-person-unchecked`).
- `modules/agent-sessions/agent-session.service.ts`: new `keepPerson`, which stores with `updateMany where personUserId null`.
- `modules/agent-sessions/agent-session.controller.ts`: calls `keepPerson` after an accepted `start` and `update`.

Outside the Scope of the Brief:

- `modules/software/project-access.ts`: exports `isProjectsMember`, built on `resolvePersonFromDirectory` and `personToIdentity`.
- `modules/agent-sessions/agent-session.repository.ts`: `sessionLine` also reads `launchedByExecutionId`.
- `modules/delivery/delivery.execution-service.ts`, `modules/delivery/delivery.managed-delegation-service.ts`, `modules/work-handoffs/work-handoffs.agent-service.ts`: pass `hasParent`.
- `modules/delivery/__tests__/delivery.delegations-http.test.ts`: four expected proofs gain `statedUserId: null`.

## My own decisions

1. **No hand-over.** `keepPerson` stores nothing when a claim, the orchestrator or the private machine already gives the session to somebody else. Without this, an administrator who updates a session of another person would become its person and take its rights.
2. **A launched session is a worker**, also an independent launch, which has `launchedByExecutionId` and no parent.
3. **A later call fills a worker from its parent only** (or a verified person or private machine, as at a start). So a worker whose orchestrator got its person late gets it with its own next update.
4. **Brief attempt of the same chat.** The stored person of the session it replaces comes before a stated one (`delivery.execution-service.ts`, `placeBriefAttempt`).
5. The stated person applies to every place that takes `personProof`, so also to an attempt, a launch or a record of external work that has no parent.
6. I replaced the Phase 1 test "stores no person from a header that states one". D02 in its present form says the opposite.

## Checks

| Check | Result |
| --- | --- |
| Vitest `src/modules/agent-sessions`, `delivery`, `work-handoffs`, `software` | 168 files passed, 44 skipped. 2153 tests passed, 518 skipped |
| The new unit tests on the Phase 1 source | 15 failed, as they should. The three rows of the order test that describe Phase 1 behaviour passed |
| `tsc --noEmit` of `apps/api` | **Did not finish.** Out of memory at 2 GB and 4 GB heap, killed at 5.6 GB |
| TypeScript diagnostics of the changed files and the callers of `personProof` only | 0 errors. This does not check the rest of the project |
| ESLint of the changed source files (before the last comment and test edits) | 0 errors, 9 warnings for unused names |
| `pnpm check:architecture` (before the last comment and test edits) | Passed |
| Prettier | My changes add no difference. See the last defect below |

## Not run

- `pnpm test:api:delivery-db`: no PostgreSQL on hz-main. `session-person.integration.test.ts` has four new or changed cases. I loaded the file once with that configuration: it failed to connect and skipped all 10 tests, so none has run. The new cases have not been seen to fail on the old code.
- The whole typecheck of `apps/api`. Run it on powerhouse.
- No database test for "delegated worker that sends the header". The unit test in `agent-session.routes.test.ts` covers it.
- No test for decision 4.

## Known limitations

- A session with no person and no other record of an owner gets the person of the first accepted `update` that states a member, whoever's agent sends it. This is what the Brief asks for.
- Each start with the header reads the Core directory once. An update reads one row more, and reads the directory only while the session has no person.
- D02 says a session stores its person "set at its start". It can now also be set later, once. The Decision may need that sentence.

## Defects noticed

None of these is urgent. All were read, not run.

- `apps/api/src/modules/agent-sessions/agent-session.service.ts:2495` and `:2954`: an Issue claim made by a start or update takes `x-actor-user-id` as its owner without a membership check. `ownerOf` (`agent-session.owner.ts:31`) reads that claim for a session without a person, so a name that is not a member can own the session. It should be checked like the stored person, or left empty. Who notices: a person who is refused with `agent-sessions/not-yours` for an owner with no name. Medium confidence; only a first-party service credential can send the header.
- `apps/api/src/http/session-auth.ts:87`: the creator of a new Run is the header value without a membership check. Its comment says provenance only, so the effect is a wrong or unknown name on a Run. Low confidence that this matters; not confirmed, it depends on who reads `createdByUserId`.
- Prettier reports differences at `9b062122d` in `delivery.execution-service.ts`, `delivery.managed-delegation-service.ts`, `agent-session.routes.test.ts` and `delivery.delegations-http.test.ts`. I did not reformat those lines. Run, high confidence. It should be formatted before the Phase 1 pull request.

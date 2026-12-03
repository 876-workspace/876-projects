# Checking the account's models before an agy launch

Issue: PROJ-267

## Requirements

| Requirement | State | Where |
| --- | --- | --- |
| Profiles naming a model the account cannot serve are refused at launch | Met for agy | `validateHarnessModel` (`refuseUnavailable`) in `cli/src/daemon/preflight.ts`; the account's own listing is kept in the model cache as `accountModels`, without catalog entries |
| `eight76 delegate` checks the account's models and refuses | Met | `runPreflight` passes `refuseUnavailable` for agy on both the full and the usage-only path. The error is `invalid-model` and names the account and the models it offers |
| Worker exits with no session and no report move to `failed` with the exit reason | Already met by the earlier phase (`no-work` in `classify.ts`); the detail now also carries the last output, so a printed model list shows up | `cli/src/daemon/classify.ts` |
| `eight76 cancel` ends a `pending` execution | Met | `end()` with `onlyUnowned` no longer treats a `pending` runtime binding as an owner (`agent-session.service.ts`) |
| Quota display does not show an unusable family as available | Met | `readAgyUsage` takes `accountModels`; rows of a family none of the account's models belong to are left out. The listing is read by `createUsageDependencies` and passed through `readHarnessUsage` |
| Tests for each rule | Met | see below |

## Decisions and limits

- Refusal applies to agy only. Other harnesses list catalog models that are not account-specific, so they still warn.
- The `agy4-neon` profile lives in `~/.876/profiles.json`, outside this repository, so I did not edit it. It is now refused at launch with the list of models agy4 offers. Remove it from that file (or point it at `gemini-4-hydrogen-xhigh`).
- A cache written before this change has no `accountModels`; a strict check refreshes it once.
- When the listing cannot be read (probe fails), no refusal happens and the old warning stays.

## Other test fixes

- `preflight.test.ts` PROJ-169 test spawned the real agy listing; it now injects `listModels`.
- `delegations.test.ts` model-rejection test picked the first terminal update, which since the earlier phase is the process-exit update; it now picks the one with `endReason: crashed`.

## Files changed

- `cli/src/daemon/preflight.ts`, `classify.ts`, `usage-readers.ts`, `usage-collector.ts`, `usage-preflight.ts`
- `apps/api/src/modules/agent-sessions/agent-session.service.ts`
- Tests: `cli/src/daemon/preflight.test.ts`, `classify.test.ts`, `usage-readers.test.ts`, `usage-collector.test.ts`, `delegations.test.ts`, `apps/api/src/modules/agent-sessions/agent-session.service.test.ts`

## Results

- `vitest` in `cli`: preflight, usage-readers, usage-collector, usage-snapshot, usage-preflight, classify, delegations, profiles-cli, incident replay: all passed.
- `vitest` in `apps/api`: `agent-session.service.test.ts` 107 passed.
- `tsc --noEmit` in `cli` through `eight76 heavy` (2500M, 2400 MB heap): admitted, exit 0, no errors. The first attempt was queued out and its exit 0 was not a pass; the coordinator's run found three type errors from an `unknown` quota state, now removed.
- `vitest` usage-readers, usage-collector, usage-snapshot, usage-preflight after that change: 57 passed.
- API typecheck not run (known to run out of memory on this host).

## Quota state decision

I did not widen the shared `LimitState` (`sdk/src/usage-ledger.ts`) to include `unknown`. The same schema validates what the machine records to the server, so an `unknown` row would be rejected or stored as a new state that every consumer would have to handle. Rows for a family the account cannot use are left out instead; when every family is left out the reading is a verified empty one.

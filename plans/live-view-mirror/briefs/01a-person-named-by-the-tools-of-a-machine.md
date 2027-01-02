# Person named by the tools of a machine

Issues: PROJ-1710. Parent: briefs/01-person-and-issue-of-a-session.md. Report: `reports/01a-person-named-by-the-tools-of-a-machine.md`.

## Objective

Every call that the hooks and the agent service make with the saved login names the person of that login, so that the server of today accepts the updates of a session on a Run without a person.

## Scope

- `cli/src/integration`: `hook-client.ts`, `hook-run.ts` (only where it makes the client), `credentials.ts`
- `cli/src/daemon`: `session-update-flush.ts`, `api.ts`

## Evidence

On 2027-01-02 the empty update of a session on a Run without a person was refused with `agent-sessions/not-found`. The same call with `x-actor-user-id` from the saved login passed the access check. The MCP server sends this header already: `mcp/src/server.ts:88-97`.

## Requirements

1. `createHookSessionApi` in `hook-client.ts` adds `x-actor-user-id` from `credentials.userId` to every request made with the saved login. Use one small helper that wraps `fetch`, keeps a header that is already set, and sends nothing for an empty value.
2. `flushPendingSessionUpdates` in `session-update-flush.ts` and the clients that `cli/src/daemon/api.ts` makes with the saved login use the same helper. `resolveDaemonCredentials` hands the user id on.
3. A request with a delegation token, a connect login or only the token of a machine gets no such header.
4. The header is not logged.

## Tests to write

| Case | Expected |
| --- | --- |
| Update, start and end by a hook with a saved login that has a user id | Header on each |
| Saved login without one | No header, the call goes out |
| Delegation token | No header |
| The held update that the agent service sends | Header |

## Constraints

No change of the server, and no other change of behaviour. This goes to `main` by itself, before the rest of the phase.

## Verification

The changed test files of `cli`, and `pnpm --filter @876/projects-cli typecheck` or the name that `cli/package.json` gives.

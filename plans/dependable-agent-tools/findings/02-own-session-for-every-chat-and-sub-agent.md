# Findings: own session for every chat and sub-agent

Line numbers are those of this branch. 1 to 3 concern rights or lost work.

## 1. A chat without a session can end or update any session it names

- Where: `mcp/src/agent-session-tools.ts:1508`
- Wrong: the check that a named `session` belongs to the caller runs only when this connection has a session, had one that ended, or holds a worker token. A chat that has not started one can send `session: <id of somebody else>` with `end` or `update`, and it is sent on. The API then checks only write access to the Project (`apps/api/src/modules/agent-sessions/agent-session.routes.ts`, `guardSessionWrite`). The owner of the other session would see it closed.
- Should: refuse a named session that this connection neither started nor owns, also when it has none of its own.
- Ran it: an unbound test server sent `session.end` for a foreign id to the API client once and answered without an error.
- Sure: yes for the tools. For the API I read the route guard and `service.end` and saw no check of the owner.

## 2. A child could be started under a session in a Project the caller may not write

- Where: `apps/api/src/modules/agent-sessions/agent-session.routes.ts:37` (`projectIdForSessionStartBody`)
- Wrong: the route checks the first Project the request names. With an Issue of an open Project and a parent in a closed one, only the first was checked, and the child was created in the closed Project. Members of the closed Project would see a foreign session there.
- Should: check both.
- Ran it: the request answered 201 before this change and 404 after it. Repaired here, because a child that names an Issue is what this phase adds.
- Sure: yes.

## 3. A late hook can put an ended conversation back into the process registry

- Where: `sdk/src/agent-lineage.ts:409` (`updatePidEntry`), called from `cli/src/integration/hook-run.ts:862`
- Wrong: it reads the entry, changes it and writes all of it, without a lock and without asking whether the entry still names the conversation of the hook. A hook of the old conversation that finishes after `/clear` can write the old conversation back, or write the old session id into the entry of the new one. The tools of the chat would then report to the old session.
- Should: change the entry only when its conversation is that of the hook, under a lock.
- Only read.
- Sure: Not confirmed. A test that holds one hook between the read and the write while another handles `/clear` would settle it.

## 4. The session tree names an Issue of a Project the reader cannot open

- Where: `apps/api/src/modules/agent-sessions/agent-session.mapper.ts:1090`
- Wrong: sessions are limited by the Project of their Run, but key, Goal name and title come from the assigned Issue. A worker on a Brief whose phase Issue is in another Project shows that Issue's key to readers without access to it. `live-record.mapper.ts` (`shownIssue`) hides it, this older view does not.
- Should: hide it here as well.
- Only read. This phase does not add to it: a child with an Issue in another Project joins a Run of that Project.
- Sure: fairly. Not confirmed that no caller filters the answer afterwards; a request for the tree as a member of one Project only would settle it.

## 5. Sub-agents of sub-agents stay behind when an orchestrator moves

- Where: `apps/api/src/modules/agent-sessions/agent-session.service.ts:1707` (`moveInProcessSubagents`)
- Wrong: only direct children move from the standing Issue to the new one. A child of a child stays on the Run of the standing Issue and shows no Issue.
- Should: move all open descendants without a Brief or an Issue of their own.
- Only read.
- Sure: yes for the query, which filters on one parent.

## 6. Threads of a Codex app-server may share one registry entry

- Where: `sdk/src/agent-lineage.ts` (`isSharedHost`), `cli/src/daemon/observer.ts:128`
- Wrong: the observer treats `codex app-server` and `opencode serve` as servers of many sessions, the registry does not. Hooks of two Codex threads would write the same entry, as two Claude chats did.
- Should: treat them as shared hosts once their tools can find their conversation another way. Codex sends a thread id with each request, which already separates the tools.
- Only read.
- Sure: Not confirmed. Running two threads of one app-server and looking at the registry would settle it.

## 7. A start without a Project asks Core inside a database transaction

- Where: `apps/api/src/modules/agent-sessions/agent-session.service.ts`, `canWriteExistingProject(existingByRef.run.projectId)` in `start`
- Wrong: the check of rights can call Core while the transaction holds its lock. `update` in the same file avoids this and says why. A slow Core would make starts fail with a timeout.
- Should: ask before the transaction.
- Only read.
- Sure: yes for the order, not measured.

## 8. Two database tests fail without this change

- Where: `apps/api/src/modules/agent-sessions/__tests__/live-records.integration.test.ts` ("answers level 1 of the example within its size") and `session-tree.integration.test.ts` ("never keeps a revision when time alone changed the answer")
- Wrong: the first answer is 6007 bytes and the limit is 6000. In the second, the same revision comes with two answers: one has `activity` and one does not, so a client that holds the revision keeps showing an old activity.
- Should: the revision covers whatever time removes from the answer; the size is brought under its limit.
- Ran both on the plan branch and on this one, with the same result.
- Sure: yes that they fail. The cause of the second is read from its output.

## 9. Three command line tests depend on the git settings of the machine

- Where: `cli/src/knowledge-sync.test.ts` (2 tests), `cli/src/run-finalize.test.ts` (1 test)
- Wrong: they expect `git@github.com:` addresses and fail where git rewrites those to https.
- Should: run git without the settings of the machine.
- Ran: 3 of 46 fail with such a setting, 46 of 46 pass without it.
- Sure: yes.

## 10. A chat whose name is `rc` is taken for a server

- Where: `sdk/src/agent-lineage.ts` (`isSharedHost`)
- Wrong: `claude --name rc` reads like the subcommand `rc`. Such a chat gets no registry entry and falls back to its environment.
- Should: know which flags take a value. The old check had the same gap and also took any prompt with the word `rc` on macOS; that part is gone.
- Only read.
- Sure: yes.

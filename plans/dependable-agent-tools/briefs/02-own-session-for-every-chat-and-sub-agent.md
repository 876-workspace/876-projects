# Own session for every chat and sub-agent

Issues: PROJ-1543, PROJ-1542, PROJ-1536. Report: `reports/02-own-session-for-every-chat-and-sub-agent.md`

## Objective

The 876 tools of a chat always act as the session of that chat, and a sub-agent that starts with its own Issue is recorded on that Issue.

## Scope

- `sdk/src/agent-lineage.ts`
- `mcp/src/client-identity.ts`, `mcp/src/work-session.ts`, and in `mcp/src/agent-session-tools.ts` the binding of a process and the start with a parent
- `cli/src/integration/hook-run.ts`, only where it registers a process
- `apps/api/src/modules/agent-sessions/agent-session.service.ts`, the start with a parent

## Current code

`claude remote-control --spawn same-dir` runs one process for each chat as its children. Seen on 2026-12-31:

```text
420 node      node --conditions=react-server dist/index.js     the 876 tools of chat B
410 2.1.358   ~/.local/share/claude/versions/2.1.358 --print --sdk-url …   chat B
300 claude    claude remote-control --name … --spawn same-dir   the shared server
200 tmux: server
```

Chat A has the same parent, 300. `~/.876/pids` held one entry for the server and none for the chats:

```json
{"pid":300,"harness":"claude-code","nativeSessionId":"<neither chat>","executionId":"agex_… of chat A"}
```

1. The native installer runs Claude Code from `…/claude/versions/<version>`. On Linux the process name is then `2.1.358`, and so is the last part of its first argument. `processHarness` and `matchHarnessProcess` (`agent-lineage.ts:229-264`) do not recognize it. `findHarnessPid` (`:289`) looks at the name alone.
2. `findHarnessPid` therefore passes the chat, skips the server with `isHostProcess`, and returns null.
3. `adoptPidSession` (`agent-session-tools.ts:434`) then asks `findHarnessAncestor` (`client-identity.ts:210`), which has no rule for shared hosts and returns the server. The entry of the server gives chat B the session of chat A.
4. `syncRootPidEntry` (`agent-session-tools.ts:1156`) writes the entry of the server again when a chat starts a session. `resolveAncestorEntry` (`agent-lineage.ts`) reads it for the lineage of new sessions, so a new chat can also become the child of another.
5. `start` in the API (`agent-session.service.ts:2085-2087`) takes the Run and the Issue of the parent whenever a parent is given. `issueKey` and the project in the call are ignored without a word.

## Target design

1. `agent-lineage.ts` recognizes the native installer by the path `/claude/versions/<version>` in the first argument, never by a bare version as a name: other tools have such names too. The same function serves `findHarnessPid`, `findHarnessAncestor` and the observer, so they agree. On macOS the name comes from `ps`; cover it as well.
2. A shared host is never the process of a session. `findHarnessAncestor` skips it as `findHarnessPid` does. Prefer one walk used by both over two that must match.
3. No entry is ever written for a shared host. An entry that exists for one is ignored by `readPidEntry` and `resolveAncestorEntry`, and removed. This cleans up the machines without a script.
4. The conversation of a chat comes from the entry of its own process, which the hook keeps current after `/clear`, and else from `CLAUDE_CODE_SESSION_ID` in its environment. The state file of that conversation (`~/.876/sessions/<id>.json`) names the session. When none of them names one, the tools have no session, and `projects_session start` creates one. They never take one from further up.
5. A start with `parent` and an Issue puts the child on that Issue: the parent stays its parent, and everything that shows or claims the Issue of the child reads the child's own. `Execution.assignedIssueId` exists and many readers prefer it over the Issue of the Run (`delivery.serializers.ts`, `execution-request.service.ts`). Find out first if the live view and the claims do too, and use it if so. If not, place the child in a Run of its Issue, as a child with a Brief of another Run is placed today. Write the choice and the reason in the report.
6. The Issue of a child may belong to another project only if the caller may write there. Otherwise the start is refused with the usual error. An unknown Issue is refused and is never replaced by the Issue of the parent.
7. A start with a parent and without an Issue behaves as today.
8. When the parent moves to another Issue, a child with its own Issue stays where it is. Look at `moveInProcessSubagents` (`agent-session.service.ts:1692`), which sets `assignedIssueId` to null for every child.

## Tests to write

Use the injected `ProcessIO`, as the present tests do, with the process tree above.

| Case | Expected |
| --- | --- |
| Two chats under one server | Each finds its own process |
| Tools of chat B, old entry on the server, state file of B exists | Session of B; the entry of the server is gone |
| The same without a state file | No session; `start` with an Issue succeeds |
| Chat B calls `end` without an id | The session of A is untouched |
| `/clear` in a chat | The new conversation, as today |
| Claude Code from npm, and in a plain terminal | As today |
| Worker launched by 876 with its token | As today |
| A tool that is not Claude, with the process name `2.1.358` | Not recognized as Claude |
| Child with its own Issue, against the database | Shown on and claiming its Issue, under its parent |
| Child with an Issue in a project the caller may not write | Refused |
| Parent moves afterwards | The child stays on its Issue |

## Constraints

- No look at process ids from the arguments of a tool call. A caller cannot name itself.
- The checks that keep one session from writing to another stay as strict as they are.

## Acceptance criteria

- [ ] All cases pass, and the first two fail on `main`.
- [ ] One place decides what a Claude Code process is and what a shared host is.

## Verification

The changed tests of `sdk`, `mcp`, `cli` and `apps/api`, `mcp/src/gateway/session.test.ts` and `security.test.ts`, the database tests of agent sessions, and the four typechecks.

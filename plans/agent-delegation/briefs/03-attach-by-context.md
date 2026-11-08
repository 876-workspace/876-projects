# Phase 03 — Attach by context: env propagation, pid registry, Brief join

Report: `plans/agent-delegation/reports/03-attach-by-context-report.md`
Decisions: D01, D03, D08. Depends on Phase 02 (session start `nativeRef`/`parent`/`briefId`, Brief attempts endpoint, runtime-update `connected`). Size: M.

## Objective

A child agent launched by any means (Bash `codex exec`/`claude -p`/`agy`, a script, another machine, a T3 thread) attaches itself to its parent and Brief without a wrapper:
env (`PROJECTS_PARENT_SESSION`, `PROJECTS_BRIEF_ID`) → process ancestry (pid registry) → `brief_context` claim → standalone. Nothing blocks.

## Current state (read these)

- Hooks: `cli/src/integration/hook-run.ts` (`handle()` ~412: builds `SessionState`, `ensureSession(title, parentSessionId?, plan?)` ~482; `session-start` case ~657 reads `event.parentNativeId`, creates a child only when the parent's local state has a `sessionId`; `agent-launch` ~754 records Agent/Task launches in `state.launches`), `hook-normalize.ts` (event kinds; `parent_session_id` → `parentNativeId` at ~155), `hook-config.ts` (installed events/matchers; PreToolUse `Bash` + `Agent|Task`), `hook-client.ts` (API: `start`, `update`, `end`, `listWorkers`, `isOpen`; now with `parent` per Phase 02).
- Local session state: `sdk/src/agent-session-state.ts` (`~/.876/sessions/<nativeId>.json`, `withSessionStateLock`, `updateState`).
- Harness hook events per harness: `HARNESS_LAUNCH_PROFILES` in `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts` (Claude Code: `SessionStart`, `SessionEnd`, `PreToolUse`, `PostToolUse`, `SubagentStart/Stop`, …; check Codex, Cursor (`sessionStart`), agy (`SessionStart`, `Stop`), opencode plugin (`session.created`, …), Gemini).
- Delegate-launch parser: `launchesDelegate()` / `detectDelegateLaunch()` in `hook-run.ts` (Phase 01 made it detection-only).
- MCP identity: `mcp/src/agent-session-tools.ts` (~167 `workerSession = config.principal?.grant.executionId ?? process.env.PROJECTS_CALLER_EXECUTION_ID`; `getCurrentSession()`), `mcp/src/server.ts` (~149 passes `getClientVersion()`), `brief_context` registration `mcp/src/tool-definitions.ts:~1404` (annotated read-only) and its handler.
- Reference ancestry walk (deleted code, read only): `git show ccd174f2:apps/projects-mcp/src/capture/host-ancestry.ts` (reads `/proc/<pid>/stat`, matches command name and versioned variants like `muse-bin-1.4.9`).
- Claude Code docs (verified 2026-11-08, code.claude.com/docs/en/hooks "Persist environment variables"): SessionStart hooks receive `CLAUDE_ENV_FILE`; append `export NAME=value` lines; Claude Code runs the file before each later Bash command. Only SessionStart/Setup/CwdChanged/FileChanged hooks get the variable. Use plain assignments (`export NAME=value` with a value of letters, digits and `_ @ % + = : , . / -`) so PowerShell users also receive it.

## Required changes

### A. SDK module `sdk/src/agent-lineage.ts` (export `@876/projects/agent-lineage`, node-only)

```ts
export const PARENT_SESSION_ENV = 'PROJECTS_PARENT_SESSION'
export const BRIEF_ENV = 'PROJECTS_BRIEF_ID'
export type HarnessKey =
  'claude-code' | 'codex' | 'cursor' | 'opencode' | 'agy' | 'gemini'
export type NativeRef = {
  harness: HarnessKey
  nativeSessionId: string
  agentId?: string
}
export function formatNativeRef(ref: NativeRef): string // "<harness>:<id>[#<agentId>]"
export function parseNativeRef(value: string): NativeRef | null
export function parseParentSession(
  value: string | undefined
): { executionId: string } | { nativeRef: NativeRef } | null // "agex_…" or native ref
export type PidEntry = {
  pid: number
  startTime: string
  harness: HarnessKey
  nativeSessionId: string
  nativeRef: string
  executionId: string | null
  cwd: string
  registeredAt: number
}
export function pidRegistryDir(homeDir: string): string // ~/.876/pids
export async function processStartTime(pid: number): Promise<string | null> // Linux /proc/<pid>/stat field 22; macOS `ps -o lstart= -p` → epoch ms string
export async function parentPid(pid: number): Promise<number | null>
export async function findHarnessPid(
  harness: HarnessKey,
  startPid?: number
): Promise<number | null> // walk ≤ 20 ancestors, match binary names per harness incl. versioned variants and node-hosted CLIs (cmdline contains the package bin)
export async function registerPid(
  homeDir: string,
  entry: PidEntry
): Promise<void> // atomic tmp+rename, 0600
export async function updatePidEntry(
  homeDir: string,
  pid: number,
  change: Partial<PidEntry>
): Promise<void>
export async function readPidEntry(
  homeDir: string,
  pid: number
): Promise<PidEntry | null> // validates startTime; deletes stale entry
export async function resolveAncestorEntry(
  homeDir: string,
  opts?: { startPid?: number; excludePid?: number }
): Promise<PidEntry | null>
export async function resolveLineage(opts: {
  env: Record<string, string | undefined>
  homeDir: string
  selfNativeRef?: string
  selfHarnessPid?: number
}): Promise<
  | { kind: 'managed'; executionId: string; briefId?: string }
  | {
      kind: 'parent'
      parent: { executionId: string } | { nativeRef: NativeRef }
      briefId?: string
      source: 'env' | 'ancestry'
    }
  | { kind: 'none'; briefId?: string }
>
```

Self-reference guard: a parent equal to `selfNativeRef`, or an ancestry hit equal to `selfHarnessPid`, is ignored. Injectable `readFile`/`exec` for tests; no network.

### B. Hooks (CLI)

1. **SessionStart (every harness that has one)**:
   - Find the harness pid (`findHarnessPid`); `registerPid` with the native ref and `executionId` if known; when the hook later creates/learns the 876 session id, `updatePidEntry` with it.
   - Claude Code only: if `CLAUDE_ENV_FILE` is set and the file does not already contain the line, append `export PROJECTS_PARENT_SESSION=claude-code:<session_id>` (session ids are UUIDs, safe for plain assignment). On `resume`/`clear`/`compact` keep it idempotent.
   - Resolve lineage with `resolveLineage`. `managed` → existing behaviour (session from `PROJECTS_EXECUTION_ID`) and send runtime-update `connected` for it. `parent` → start the child session immediately via the hook client with `parent` (execution id or native ref), `nativeRef` (own), `briefId` (from `PROJECTS_BRIEF_ID`), title from a matched launch intent (below) or "Delegated work". `none` → existing lazy root behaviour (unchanged).
   - Never block: all of this is inside the existing timeout/fail-open structure; pid registration and env-file writes happen before any network call.
2. **PreToolUse Bash (Claude Code)**: when `detectDelegateLaunch()` matches, record a launch intent in the parent's local state (`state.launches`, add `{ kind: 'delegate', harness, toolUseId, at, agentId? }`; keep the 20-entry, 10-minute bounds). Return `''`.
3. **Child title from intents**: when a child attaches with a native-ref parent on the same host, read the parent's local state (`readState(homeDir, parentNativeSessionId)`), take the oldest unmatched `delegate` intent whose harness equals the child's, use `"<harness> worker"` plus its description if present as the initial title, and mark the intent matched (under the parent's lock).
4. **SessionEnd**: if this session is a child (has a parent) and the API shows no report on its execution, write a minimal recovery report (`sourceRef: hook:recovery:<executionId>`, status `partial`, body: "Exit: session ended without a report (cause unknown)", `git diff --stat` of cwd when it is a git tree, Checks: none observed); then end the session as today. Delete the pid registry entry.
5. Update `hook-config.ts` only if a harness needs an additional event for SessionStart-equivalent registration (document per harness what you enabled: Codex, Cursor, agy, Gemini, opencode plugin).

### C. MCP

1. **Startup identity**: if no principal/`PROJECTS_EXECUTION_ID`, map the MCP client name (`getClientVersion()`) to a `HarnessKey`, `findHarnessPid` from the MCP's own ppid chain, `readPidEntry`; if it has an `executionId`, adopt it as the current session. Else keep current behaviour.
2. **`brief_context` becomes the join call** (D08): description "Worker entry point: returns your assignment (Brief, issue, scope, decisions, earlier attempts) and registers this session as an attempt on the Brief. Call it first.". Annotations: not read-only, idempotent. Handler: call the Phase 02 attempts endpoint with `{ sessionId: current session if any, nativeRef (from pid entry), parent (from resolveLineage when kind=parent) }`, adopt the returned execution as the current session, update the pid entry's `executionId`, send runtime-update `connected`, then return the context (existing payload + `attempt`, `attempts`). If the endpoint fails, still return the read-only context with a one-line warning (fail open).
3. Tool policy: `brief_context` stays available in every profile.

### D. Docs

`docs/projects/mcp-agent-guide.md` § "Typed briefs and delegate context" and § "Native-session binding": document the resolution order, env vars, pid registry, `brief_context` join semantics.

## Agent-facing text (install verbatim)

`brief_context` and `session_start` descriptions (`plans/agent-delegation/guidance/tools.md`); `GUIDANCE_NUDGE` and the three `ACTIVE_LINE` variants (`guidance/runtime-text.md` §1; root, child with Brief, child without Brief); the hook recovery report (`guidance/runtime-text.md` §6 "Hook").

## Scope paths

`sdk/src/agent-lineage.ts` (+ test, + `sdk/package.json` export), `sdk/src/agent-session-state.ts` (launch intent shape only), `cli/src/integration/hook-run.ts`, `hook-normalize.ts`, `hook-config.ts`, `hook-client.ts`, `cli/src/integration/*.test.ts`, `mcp/src/agent-session-tools.ts`, `mcp/src/server.ts` (startup identity hook-in), `mcp/src/tool-definitions.ts` (brief_context registration), the brief_context handler file, `mcp/src/tool-policy.ts` (annotation only), MCP tests, `docs/projects/mcp-agent-guide.md`.

Forbidden: daemon code (Phase 04), API changes (report missing endpoints in "Not done" instead).

## Tests

- SDK: native ref format/parse; `parseParentSession`; pid registry atomic write, stale detection by start time (simulate with injected reader), deletion; `findHarnessPid` with fake `/proc` reader (exact name, versioned name, node-hosted cmdline); `resolveLineage` order and self-reference guards.
- CLI: SessionStart writes the env line once (temp `CLAUDE_ENV_FILE`), registers the pid entry, starts a child with `parent` when `PROJECTS_PARENT_SESSION` is set (mock hook client), does not for self-reference; PreToolUse records a delegate intent and returns `''`; SessionEnd recovery report when no report exists (mock).
- MCP: startup adoption from a pid entry; `brief_context` join calls the endpoint, adopts the execution, falls back to read-only on failure.
- MCP typecheck; CLI typecheck (try once).

## Acceptance

- From a Claude Code session with hooks installed, a Bash `env | grep PROJECTS_PARENT_SESSION` shows `claude-code:<session id>` (orchestrator verifies manually; record what you could verify).
- A process whose env has `PROJECTS_PARENT_SESSION` attaches as a child at SessionStart; a process without env but with a registered ancestor attaches via ancestry; a session that only calls `brief_context` becomes an attempt on that Brief.
- No path waits on the network before the harness can proceed beyond the existing hook budget.

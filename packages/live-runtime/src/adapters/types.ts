/** Phase 1 harnesses with first-party-documented hook surfaces. */
export type GuardHarness = 'claude-code' | 'codex' | 'muse-code'

export type GuardHookEvent =
  | 'PreToolUse'
  | 'SessionStart'
  | 'PostToolUse'
  | 'Stop'
  | 'SessionEnd'
  | 'SubagentStart'
  | 'SubagentStop'
  | 'TaskCreated'
  | 'TaskCompleted'
  | 'other'

/** Harness-neutral tool call normalized from a hook stdin payload. */
export type NormalizedToolCall = {
  harness: GuardHarness
  event: GuardHookEvent
  /** Exact native session id (never inferred from anything else). */
  sessionId: string
  /** Subagent/teammate id when the hook fired inside one. */
  agentId: string | null
  toolName: string | null
  toolInput: unknown
  /** Exact tool-call id for guard/evidence reconciliation. */
  toolUseId: string | null
  cwd: string | null
  transcriptPath: string | null
}

export type GuardOutput = {
  exitCode: 0 | 2
  stdout: string
  stderr: string
}

export type HarnessAdapter = {
  id: GuardHarness
  /**
   * Parse a hook stdin payload. Returns null when the payload is missing
   * session/tool identity the guard must have (the guard denies those).
   */
  parse(payload: unknown): NormalizedToolCall | null
}

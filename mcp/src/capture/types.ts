export type CaptureEventName =
  | 'session-start'
  | 'session-end'
  | 'stop'
  | 'pre-compact'
  | 'post-compact'
  | 'tool-start'
  | 'tool-finish'
  | 'tool-failure'
  | 'subagent-start'
  | 'subagent-stop'

export type CaptureHarness = 'claude-code' | 'codex-cli' | 'cursor' | string

export type CaptureHookEvent = {
  harness: CaptureHarness
  event: CaptureEventName
  nativeSessionId: string
  nativeAgentId?: string
  transcriptPath?: string | null
  agentTranscriptPath?: string | null
  model?: string | null
  timestamp: number
  metadata: Record<string, string | number | boolean | null>
}

export type AgentTraceEvent = {
  version: 1
  at: number
  harness: string
  nativeSessionId: string
  nativeAgentId?: string
  projects: {
    harnessSessionId?: string
    runId?: string
    executionId?: string
    stepId?: string
  }
  event:
    | 'session.start'
    | 'session.end'
    | 'turn.stop'
    | 'tool.start'
    | 'tool.finish'
    | 'tool.failure'
    | 'subagent.start'
    | 'subagent.stop'
    | 'compact.start'
    | 'compact.finish'
  tool?: {
    name: string
    durationMs?: number
    success?: boolean
  }
  metadata?: Record<string, string | number | boolean | null>
}

export type TranscriptInspection = {
  messageCount: number
  startedAt: number | null
  endedAt: number | null
  sourceFormatVersion: string | null
  format: 'jsonl' | 'text'
}

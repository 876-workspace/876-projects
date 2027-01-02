/**
 * What the mirror needs from one coding tool: where the tool keeps the record
 * of a session, and how that record reads.
 */
import type { AgentActivityKind } from '@876/projects/agent-activity'
import type { ReportedTodo } from '@876/projects/session-states'

import type { HookHarness } from '../../integration/hook-normalize.js'

export type MirroredSession = {
  /** The 876 session, `agex_…`. */
  executionId: string
  /** The id the tool gives the session. A sub-agent has that of its parent. */
  nativeSessionId: string
  harness: HookHarness
  configDir: string
  cwd: string
  /** For a sub-agent, its own transcript. */
  transcriptFile: string
  /** Set for a sub-agent only. */
  agentId?: string
}

/** Only a list that was read can replace or clear one. */
export type TodosReading =
  | { kind: 'read'; todos: ReportedTodo[] }
  /** The tool keeps none for this session. */
  | { kind: 'absent' }
  | { kind: 'unreadable'; reason: string }

export type ToolState = {
  todos: TodosReading
  /** `at` is Unix seconds. */
  activity: { text: string; kind: AgentActivityKind; at: number } | null
  model?: string
  effort?: string
  folder?: string
  branch?: string
}

export interface ToolSource {
  harness: HookHarness
  /** Files or folders whose time tells that something changed. */
  places(session: MirroredSession): Promise<string[]>
  /** `before` is the state this source returned last for the session. */
  read(session: MirroredSession, before: ToolState | null): Promise<ToolState>
}

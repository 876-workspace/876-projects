/** Presentational view models for the restored Live card. */
export type PresenceState = 'live' | 'quiet' | 'lost' | 'ended'

export type PresenceExecution = {
  id: string
  parentId: string | null
  /** Unix seconds. */
  startedAt: number
  finishedAt: number | null
  lastActivityAt: number
  state: PresenceState
  live: boolean
  harnessName: string
  harnessIconKey: string | null
  modelName: string | null
  /** Model/provider brand mark; the main avatar. */
  modelIconKey: string | null
  /** Assignment: the session title, never a raw id. */
  title: string
  todos: PresenceTodo[]
  taskCounts: { total: number; completed: number; inProgress: number }
  role: string | null
  /** Display label, e.g. "High". */
  reasoning: string | null
  currentTask: string | null
}

export type PresenceTodoStatus =
  'pending' | 'in-progress' | 'completed' | 'skipped'

export type PresenceTodo = {
  id: string
  title: string
  status: PresenceTodoStatus
}

export type PresenceTone = 'neutral' | 'good' | 'bad'

export type PresenceCardModel = {
  id: string
  title: string
  issueKey: string | null
  projectName: string | null
  destination: string | null
  /** Header status label: Live / Quiet / Telemetry lost / Completed ... */
  status: string
  terminal: boolean
  phase: { label: string; tone: PresenceTone }
  description: string
  summary: string | null
  lastActivityAt: number
  executions: PresenceExecution[]
  todos: PresenceTodo[]
  taskCounts: {
    total: number
    completed: number
    inProgress: number
    blocked: number
    failed: number
  }
}

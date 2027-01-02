import type { StoredEndReason } from '@876/projects/agent-end-reason'
import type {
  AgentSessionRuntime,
  LiveAgentCounts,
  Run,
  RunMilestone,
} from '@876/projects/contracts'

/** Presentational view models for the restored Live card. */
export type PresenceState = 'live' | 'quiet' | 'lost' | 'inactive' | 'ended'

/** Latest Execution Report marker; `undefined` on the execution means unknown. */
export type PresenceReport = {
  title: string
  /** `final` or `partial`. */
  status: string
}

/** What draws the logo of an agent and its live dot. */
export type AvatarAgent = Pick<
  PresenceExecution,
  | 'id'
  | 'live'
  | 'queued'
  | 'launchFailed'
  | 'endReason'
  | 'harnessName'
  | 'harnessIconKey'
  | 'modelKey'
  | 'modelName'
  | 'modelIconKey'
>

/** How the run is organised, derived from the session tree. */
export type PresenceShape = 'solo' | 'orchestrated' | 'chain'

export type PresenceExecution = {
  id: string
  parentId: string | null
  /** Distance from the root session; 0 for the lead. */
  depth: number
  /** `null` = no report filed; `undefined` = not known (server not filled in). */
  report?: PresenceReport | null
  /** Unix seconds. */
  startedAt: number
  finishedAt: number | null
  lastActivityAt: number
  state: PresenceState
  live: boolean
  /** Launched but not started yet: no harness, telemetry or activity to show. */
  queued?: boolean
  /** Ended before it ever ran, so it may have no tool to name. */
  launchFailed?: boolean
  harnessName: string
  harnessIconKey: string | null
  /** Raw harness key as recorded, for a retry on the same or another model. */
  harnessKey?: string | null
  modelKey?: string | null
  /** False when the AI catalog has no such model. */
  inCatalog?: boolean
  rawModelIdentifier?: string | null
  modelName: string | null
  /** Model/provider brand mark; the main avatar. */
  modelIconKey: string | null
  /** Assignment: the session title, never a raw id. */
  title: string
  /** Stable descriptive name; `title` follows the active task while live. */
  stableTitle?: string
  /** One or two sentences on what this agent did or is doing. */
  summary?: string | null
  todos: PresenceTodo[]
  taskCounts: { total: number; completed: number; inProgress: number }
  role: string | null
  /** The agent type's name stored at launch, such as "Writer". */
  typeName?: string | null
  outcome?: string | null
  /** Why it ended, when the supervisor or worker recorded it. */
  endReason?: { reason: StoredEndReason; detail: string | null } | null
  changedPathCount?: number
  /**
   * Execution id of a newer attempt at the same work: a later Run attempt on
   * the same Issue, or a relaunch of the same Brief, task or named worker.
   */
  supersededBy?: string | null
  /** Earlier attempts this row replaced, oldest first; only on the newest. */
  earlierAttempts?: PresenceExecution[]
  /** Issue this worker serves, for grouping attempts. */
  issueId?: string | null
  assignment?: {
    task: { id: string; title: string } | null
    brief: { id: string; title: string } | null
  }
  runtime?: {
    provider: string
    authority: string
    accessMode: string | null
    threadRef?: string | null
    machineId?: string | null
    metadata?: Record<string, unknown> | null
  } | null
  /** Live telemetry folded by the server: tool, files, tokens, waiting reason, end class. */
  runtimeSummary?: AgentSessionRuntime
  /** Display label, e.g. "High". */
  reasoning: string | null
  currentTask: string | null
  /** Latest sanitized "doing now" signal; absent when the harness reports none. */
  activity?: {
    text: string
    kind: string
    at: number
    title: string | null
  } | null
  /** Working stage while the agent is open; null once ended. */
  stage?: PresenceStage | null
}

export type PresenceTodoStatus =
  'pending' | 'in-progress' | 'completed' | 'skipped'

export type PresenceTodo = {
  id: string
  title: string
  status: PresenceTodoStatus
  workerIds?: string[]
  workerStates?: Record<string, string>
  workerStatus?: string | null
}

/** A delegated access request waiting on the parent's approval. */
export type PresenceAccessRequest = {
  id: string
  executionId: string
  issueId: string
  capability: string
  reason: string | null
  status: string
}

export type PresenceTone = 'neutral' | 'good' | 'bad'

/** The agent's declared working stage; mirrors the session contract. */
export type PresenceStage =
  | 'planning'
  | 'implementing'
  | 'verifying'
  | 'reviewing'
  | 'blocked'
  | 'waiting'

export type PresenceCardModel = {
  stageHistory?: { stage: PresenceStage; at: string }[]
  milestones?: RunMilestone[]
  attempts?: Run['attempts']
  runId?: string
  id: string
  /** The Goal's name for an orchestrator, else the session's name. */
  title: string
  /** The lead session's own name when the title is its Goal's. */
  sessionTitle?: string | null
  /** The Goal the title names; its summary is read when the details open. */
  goalId?: string | null
  /** The Goal's summary when it is already known. */
  goalSummary?: string | null
  /** On an independent orchestrator: the session it was launched from. */
  launchedBy?: string
  issueKey: string | null
  /** The session sits on the standing no-Issue bucket, so it has no Issue yet. */
  unplanned?: boolean
  projectName: string | null
  destination: string | null
  /** Header status label. */
  status: string
  terminal: boolean
  phase: { label: string; tone: PresenceTone }
  /** Working stage; `null` once the card is terminal. */
  stage: PresenceStage | null
  /** The agent's latest note (what it needs, when waiting or blocked). */
  note: string | null
  /** solo: no workers; orchestrated: parallel workers; chain: sequential or nested. */
  shape: PresenceShape
  description: string
  summary: string | null
  lastActivityAt: number
  executions: PresenceExecution[]
  /**
   * The agents under the lead as counts, on a card read from level 1 of the
   * live records, which holds no row of them.
   */
  agentCounts?: LiveAgentCounts
  /**
   * The logos of the workers, from level 1 of the live records. The open card
   * keeps them, so opening it does not change them.
   */
  workerLogos?: { shown: AvatarAgent[]; more: number }
  /** Other top-level sessions of the Run, listed on the lead's card. */
  peerIds?: string[]
  todos: PresenceTodo[]
  /** Children's access requests that were not answered yet, from the parent session. */
  pendingAccessRequests?: PresenceAccessRequest[]
  taskCounts: {
    total: number
    completed: number
    inProgress: number
    blocked: number
    failed: number
  }
}

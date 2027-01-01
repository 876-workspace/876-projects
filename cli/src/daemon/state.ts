import type { ReportFileState } from './worker-file-report.js'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

import type { AgentEndReason } from '@876/projects/agent-end-reason'
import type {
  DaemonEntryPhase,
  LaunchTapParams,
} from '@876/projects/agent-daemon'
import type { RuntimeStatus } from '@876/projects'

import type { Baseline } from './baseline.js'

export type ExitCause =
  'exit' | 'max-runtime' | 'cancelled' | 'lost' | 'dependency-failed'
export type StoppedLeftoverProcess = {
  pid: number
  name: string
  args?: string[]
}
export type ExitRecord = {
  at: number
  code: number | null
  /** False when the daemon was not the parent and could not read the status. */
  known: boolean
  signal: string | null
  cause: ExitCause
  /** Cancel reason or lost detail. */
  detail: string | null
  /** Descendants left running after the leader exited that the daemon stopped after the grace period. */
  leftoverProcessesStopped?: StoppedLeftoverProcess[]
}

/** One process the daemon watches (observed) or runs (managed). */
export type Entry = {
  id: string
  managed: boolean
  phase: DaemonEntryPhase
  pid: number | null
  startTime: string | null
  executionId: string | null
  parentExecutionId: string | null
  briefId: string | null
  nativeRef: string | null
  t3Thread?: boolean
  threadRef?: string | null
  /** Ordered launch profiles and account labels retained across startup retries. */
  startupAttempts?: string[]
  cwd: string
  /** The tool folder of a session that no launch of ours started. */
  configDir?: string
  registeredAt: number
  spawnedAt: number | null
  /** The report file as it was before the worker started, null for none. */
  reportFileBefore?: ReportFileState | null
  baseline: Baseline | null
  /** Launch request without its environment, which can hold credentials. */
  launch: {
    runId?: string | null
    command: string[]
    maxRuntimeMs: number | null
    after: string[]
    join?: boolean
    minMemoryMb: number
    route: string | null
    harness: string | null
    model: string | null
    account: string | null
    /** The account label the usage ledger keys this launch's quota under. */
    usageAccount?: string | null
    accountRef?: string | null
    /** Non-secret account config directory env vars (HOME, CODEX_HOME, CLAUDE_CONFIG_DIR). */
    installEnv?: Record<string, string>
    /** Verified harness CLI version at launch, when known. */
    harnessVersion?: string | null
    /** Absolute path of the report file the worker writes, if the launch named one. */
    reportPath: string | null
    /** The worker prompt asked the harness to create a goal. */
    goalRequested?: boolean
    tap?: LaunchTapParams | null
  } | null
  deadlineAt: number | null
  startupUnconfirmed: boolean
  /** Observer registration was refused by 876 while the process remained alive. */
  observerRefused?: boolean
  observerRefusedReason?: string | null
  /** Another live process shares this process's git work tree. */
  sharedTree: boolean
  exit: ExitRecord | null
  recoveryReportId: string | null
  /** When the parent was told the report is ready; once per process. */
  reportReadyAt: number | null
  runtimeStatus: RuntimeStatus | null
  endReason: AgentEndReason | null
  endDetail?: string
  reportId: string | null
  seq: number | null
  finalizedAt: number | null
}

export type DaemonState = { eventSeq: number; entries: Record<string, Entry> }
export const emptyState = (): DaemonState => ({ eventSeq: 0, entries: {} })

export const JOURNAL_EVENT_TYPES = [
  'watch.registered',
  'launch.requested',
  'launch.queued',
  'launch.spawned',
  'startup.unconfirmed',
  'observer.refused',
  'observer.registered',
  'process.exited',
  'report.recovery_submitted',
  'report.worker_file_submitted',
  'process.finalized',
  'sync.failed',
] as const
export type JournalEvent = {
  ts: number
  type: (typeof JOURNAL_EVENT_TYPES)[number]
  id?: string
  /** A new entry (registered or requested). */
  entry?: Entry
  /** Fields changed on an existing entry. */
  patch?: Partial<Entry>
  message?: string
}

/** Applies one journal event; replaying the journal rebuilds the state. */
export function applyEvent(state: DaemonState, event: JournalEvent) {
  if (!event.id) return
  if (event.entry) state.entries[event.id] = event.entry
  const entry = state.entries[event.id]
  if (entry && event.patch) Object.assign(entry, event.patch)
  if (event.type === 'process.finalized' && event.patch?.seq)
    state.eventSeq = Math.max(state.eventSeq, event.patch.seq)
}

export async function readState(file: string): Promise<DaemonState> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as DaemonState
  } catch {
    return emptyState()
  }
}

export async function writeState(file: string, state: DaemonState) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = `${file}.tmp`
  await writeFile(tmp, JSON.stringify(state), { mode: 0o600 })
  await rename(tmp, file)
}

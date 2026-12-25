import { createHash } from 'node:crypto'

import type { AgentSession, RecordUsageInput } from '@876/projects'
import { readFileTail } from './account-profile.js'
import { identifySession } from './resume.js'
import {
  findSessionFiles,
  launchConfigDir,
  sessionTool,
} from './session-artifacts.js'
import { createClaudeUsageReader } from './usage-claude.js'
import { createCodexUsageReader } from './usage-codex.js'
import { readCodexRollout } from './usage-readers.js'
import {
  readSessionFiles,
  type SessionReadState,
  type UsageRecord,
} from './usage-session.js'
import type { Outbox } from './outbox.js'
import type { DaemonApi } from './api.js'

/** The most records that one upload holds. */
export const USAGE_BATCH = 500

export type UsageCaptureEntry = {
  nativeRef: string | null
  launch: {
    command: string[]
    accountRef?: string | null
    usageAccount?: string | null
    /** The launch's own non-secret folders, such as `CLAUDE_CONFIG_DIR`. */
    installEnv?: Record<string, string>
  } | null
}

export type UsageCaptureState = {
  running: Promise<void> | null
  session: SessionReadState | null
  /** A hash of the counts last sent for each request. */
  sent: Map<string, string>
  /** The tool's own total, from the last result of a headless run. */
  harnessTotalTokens: number | null
}

export function createUsageCaptureState(): UsageCaptureState {
  return {
    running: null,
    session: null,
    sent: new Map(),
    harnessTotalTokens: null,
  }
}

export type UsageCaptureDeps = {
  api: Pick<DaemonApi, 'session' | 'usageTrackingEnabled'> | null
  outbox: Pick<Outbox, 'enqueue'>
  homeDir: string
  machineId: string
  log: (message: string) => void
}

export type SessionUsage = {
  /** False when the session left no file on this machine. */
  found: boolean
  records: UsageRecord[]
  /** The tool's own total, when the files hold one. */
  toolTotal: number | null
  /** The newest main file. */
  mainFile: string | null
}

/** Reads the usage in the files of one session. Null for a tool without a reader. */
export async function readSessionUsage(input: {
  homeDir: string
  harness: string
  nativeSessionId: string
  configDir?: string | null
  /** The launch's model, for a file that names none. */
  fallbackModel?: string
  /** Whether a session that this one started has an execution of its own. */
  hasOwnExecution?: (nativeSessionId: string) => boolean
  /** Kept between reads of a running session. */
  state: Pick<UsageCaptureState, 'session'>
  final: boolean
  onSkipped: (count: number) => void
}): Promise<SessionUsage | null> {
  const { harness, nativeSessionId, state } = input
  const tool = sessionTool(harness)
  if (!tool) return null
  const files = await findSessionFiles(input)
  const agents = files.agents.filter(
    (file) => tool === 'claude' || !input.hasOwnExecution?.(file.agentId)
  )
  const mainFile = files.main[0] ?? null
  if (!mainFile && agents.length === 0)
    return { found: false, records: [], toolTotal: null, mainFile }

  state.session ??= {
    reader:
      tool === 'claude'
        ? createClaudeUsageReader({ sessionId: nativeSessionId })
        : createCodexUsageReader({
            sessionId: nativeSessionId,
            fallbackModel: input.fallbackModel,
          }),
    files: new Map(),
  }
  await readSessionFiles({
    state: state.session,
    files: [...files.main.map((path) => ({ path, agentId: null })), ...agents],
    final: input.final,
    onSkipped: input.onSkipped,
  })
  const { reader } = state.session
  return {
    found: true,
    records: reader.records(input.final),
    toolTotal: reader.toolTotal(),
    mainFile,
  }
}

/** A short hash of everything a record says about its request. */
function recordHash(record: UsageRecord): string {
  const { observedAt: _observedAt, requestKey: _requestKey, ...counts } = record
  return createHash('sha1')
    .update(JSON.stringify(Object.entries(counts).sort()))
    .digest('hex')
    .slice(0, 12)
}

function batchKey(executionId: string, sent: readonly string[]): string {
  const sha1 = createHash('sha1')
    .update([...sent].sort().join('\n'))
    .digest('hex')
  return `usage:${executionId}:${sha1}`
}

/**
 * Sends the requests of a session that are new or changed since the last
 * read. The last read of an ended session also says that it was the last one.
 */
export async function captureUsage(input: {
  deps: UsageCaptureDeps
  entry: UsageCaptureEntry
  executionId: string | null
  state: UsageCaptureState
  /** The session has ended, so this is its last read. */
  final: boolean
  session?: Pick<AgentSession, 'projectId' | 'identity'> | null
  /** Whether a session that this one started has an execution of its own. */
  hasOwnExecution?: (nativeSessionId: string) => boolean
  label?: string
}): Promise<void> {
  const { deps, entry, executionId, state, final } = input
  if (!executionId) return
  const label = input.label ?? entry.nativeRef ?? executionId
  try {
    const identity = identifySession(entry)
    if (!identity || !sessionTool(identity.harness)) return
    const session =
      input.session ?? (await deps.api?.session(executionId)) ?? null
    if (!session?.projectId) return
    if (!(await usageTrackingEnabled(deps.api, session.projectId))) return

    const usage = await readSessionUsage({
      homeDir: deps.homeDir,
      ...identity,
      configDir: launchConfigDir(identity.harness, entry.launch?.installEnv),
      state,
      final,
      fallbackModel: session.identity.model.value ?? undefined,
      hasOwnExecution: input.hasOwnExecution,
      onSkipped: (count) =>
        deps.log(
          `usage: skipped ${count} unreadable lines in a ${identity.harness} session file of ${executionId}`
        ),
    })
    if (!usage) return
    if (!usage.found) {
      // While the session runs, its file can still appear.
      if (!final) return
      deps.log(
        `usage: no ${identity.harness} session file found for ${executionId}`
      )
      await deps.outbox.enqueue(
        `${batchKey(executionId, [])}:missing`,
        executionId,
        { kind: 'usage', body: { observations: [], fileMissing: true } }
      )
      return
    }

    const fresh = usage.records.flatMap((record) => {
      const hash = recordHash(record)
      return state.sent.get(record.requestKey) === hash
        ? []
        : [{ record, hash }]
    })
    const total = state.harnessTotalTokens ?? usage.toolTotal
    for (let i = 0; i < fresh.length || (final && i === 0); i += USAGE_BATCH) {
      const batch = fresh.slice(i, i + USAGE_BATCH)
      const last = final && i + USAGE_BATCH >= fresh.length
      const body: RecordUsageInput = {
        observations: batch.map(({ record }) => record),
        ...(last ? { final: true } : {}),
        ...(last && total !== null ? { harnessTotalTokens: total } : {}),
      }
      const key = batchKey(
        executionId,
        batch.map(({ record, hash }) => `${record.requestKey}:${hash}`)
      )
      await deps.outbox.enqueue(last ? `${key}:final` : key, executionId, {
        kind: 'usage',
        body,
      })
      for (const { record, hash } of batch)
        state.sent.set(record.requestKey, hash)
    }

    if (sessionTool(identity.harness) === 'codex' && usage.mainFile)
      await sendCodexLimits({
        deps,
        executionId,
        path: usage.mainFile,
        accountRef:
          entry.launch?.accountRef ?? entry.launch?.usageAccount ?? 'codex',
      })
  } catch (error) {
    deps.log(
      `usage capture failed for ${label}: ${error instanceof Error ? error.name : 'unknown error'}`
    )
  }
}

/** How many bytes from the end of a session file hold its last limits. */
const LIMITS_TAIL_BYTES = 8 * 1024 * 1024

/** A Codex session file also holds the limits of its account. */
async function sendCodexLimits(input: {
  deps: UsageCaptureDeps
  executionId: string
  path: string
  accountRef: string
}): Promise<void> {
  const { deps } = input
  const text = await readFileTail(input.path, LIMITS_TAIL_BYTES)
  const { limits } = readCodexRollout(text, {
    machineId: deps.machineId,
    accountRef: input.accountRef,
    harnessKey: 'codex',
  })
  if (limits.length === 0) return
  await deps.outbox.enqueue(
    `limits:${deps.machineId}:${limits[0]!.observedAt}`,
    input.executionId,
    { kind: 'limits', body: { snapshots: limits } }
  )
}

async function usageTrackingEnabled(
  api: Pick<DaemonApi, 'usageTrackingEnabled'> | null,
  projectId: string
): Promise<boolean> {
  if (!api?.usageTrackingEnabled) return false
  try {
    return await api.usageTrackingEnabled(projectId)
  } catch {
    return false
  }
}

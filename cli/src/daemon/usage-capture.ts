import { createHash } from 'node:crypto'

import type { AgentSession, RecordUsageInput } from '@876/projects'
import { readState, sessionsDir } from '@876/projects/agent-session-state'
import { readFileTail } from './account-profile.js'
import { identifySession } from './resume.js'
import { entriesOf, sessionConfigDir } from './session-artifacts.js'
import { readCodexRollout } from './usage-readers.js'
import type { SessionReadState, UsageRecord } from './usage-session.js'
import {
  readSessionUsage,
  sessionUsageReader,
  type SessionRead,
} from './usage-sources.js'
import { scanPidRegistry } from './watcher.js'
import type { OutputUsage } from './taps/types.js'
import type { Outbox } from './outbox.js'
import type { DaemonApi } from './api.js'

/** The most records that one upload holds. */
export const USAGE_BATCH = 500

export type UsageCaptureEntry = {
  nativeRef: string | null
  launch: {
    command: string[]
    harness?: string | null
    accountRef?: string | null
    usageAccount?: string | null
    /** The launch's own non-secret folders, such as `CLAUDE_CONFIG_DIR`. */
    installEnv?: Record<string, string>
  } | null
  /** The tool folder that a hook reported for a session without a launch. */
  configDir?: string
}

export type UsageCaptureState = {
  running: Promise<void> | null
  session: SessionReadState | null
  /** What the tool wrote on its output, for a tool that keeps no file of it. */
  output: Map<string, OutputUsage>
  /** The last read failed, and its reason was logged. */
  failed: boolean
  /** A hash of the counts last sent for each request. */
  sent: Map<string, string>
  /** The tool's own total, from the last result of a headless run. */
  harnessTotalTokens: number | null
}

export function createUsageCaptureState(): UsageCaptureState {
  return {
    running: null,
    session: null,
    output: new Map(),
    failed: false,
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

/** Usage that a launched run printed, as records of its execution. */
function outputRecords(
  executionId: string,
  nativeSessionId: string | null,
  fallbackModel: string | undefined,
  output: Iterable<OutputUsage>
): UsageRecord[] {
  return [...output].map(({ id, harness, rawModel, ...usage }) => {
    const model = rawModel ?? fallbackModel
    return {
      ...usage,
      requestKey: `${harness}:${executionId}:${id}`,
      source: 'harness-output',
      harnessKey: harness,
      ...(nativeSessionId ? { nativeSessionId } : {}),
      querySource: 'main',
      ...(model ? { rawModel: model } : {}),
    }
  })
}

/** The session that a hook or the output reader registered for an execution. */
async function registeredSession(
  homeDir: string,
  executionId: string,
  harness: string
): Promise<{ harness: string; nativeSessionId: string } | null> {
  const process = (await scanPidRegistry(homeDir)).find(
    (entry) => entry.executionId === executionId
  )
  if (process)
    return {
      harness: process.harness,
      nativeSessionId: process.nativeSessionId,
    }
  for (const { name } of await entriesOf(sessionsDir(homeDir))) {
    if (!name.endsWith('.json')) continue
    const nativeSessionId = decodeURIComponent(name.slice(0, -'.json'.length))
    const state = await readState(homeDir, nativeSessionId).catch(() => null)
    if (state?.sessionId === executionId) return { harness, nativeSessionId }
  }
  return null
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
    let identity = identifySession(entry)
    const harness = identity?.harness ?? entry.launch?.harness ?? ''
    const reader = sessionUsageReader(harness)
    if (!reader && state.output.size === 0) return
    if (reader && !identity) {
      // While the session runs, the tool can still name it.
      if (!final) return
      identity = await registeredSession(deps.homeDir, executionId, harness)
    }
    const session =
      input.session ?? (await deps.api?.session(executionId)) ?? null
    if (!session?.projectId) return
    if (!(await usageTrackingEnabled(deps.api, session.projectId))) return

    const fallbackModel = session.identity.model.value ?? undefined
    const records = outputRecords(
      executionId,
      identity?.nativeSessionId ?? null,
      fallbackModel,
      state.output.values()
    )
    let total = state.harnessTotalTokens
    let limitsFile: string | null = null
    if (reader) {
      const usage: SessionRead = identity
        ? await readSessionUsage(reader, {
            homeDir: deps.homeDir,
            nativeSessionId: identity.nativeSessionId,
            configDir: sessionConfigDir(harness, entry),
            state,
            final,
            fallbackModel,
            hasOwnExecution: input.hasOwnExecution,
            onSkipped: (count) =>
              deps.log(
                `usage: skipped ${count} unreadable lines in a ${harness} session file of ${executionId}`
              ),
          })
        : { state: 'missing' }
      if (usage.state === 'failed') {
        if (!state.failed)
          deps.log(
            `usage: ${harness} session of ${executionId} not read: ${usage.reason}`
          )
        state.failed = true
        return
      }
      state.failed = false
      if (usage.state === 'missing') {
        // While the session runs, its file can still appear.
        if (!final) return
        deps.log(
          identity
            ? `usage: no ${harness} session file found for ${executionId}`
            : `usage: the ${harness} session of ${executionId} is not known`
        )
        await deps.outbox.enqueue(
          `${batchKey(executionId, [])}:missing`,
          executionId,
          { kind: 'usage', body: { observations: [], fileMissing: true } }
        )
        return
      }
      records.push(...usage.records)
      total ??= usage.harnessTotalTokens
      limitsFile = usage.limitsFile ?? null
    }

    const accountRef = entry.launch?.accountRef
    const fresh = records.flatMap((reading) => {
      const record = accountRef ? { ...reading, accountRef } : reading
      const hash = recordHash(record)
      return state.sent.get(record.requestKey) === hash
        ? []
        : [{ record, hash }]
    })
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

    if (limitsFile)
      await sendCodexLimits({
        deps,
        executionId,
        path: limitsFile,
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

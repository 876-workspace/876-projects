import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { dirname } from 'node:path'

import type { AgentSession } from '@876/projects'
import { identifySession } from './resume.js'
import { findTranscript } from './session-artifacts.js'
import {
  buildFingerprint,
  readClaudeSession,
  readCodexRollout,
  type HistoryUsageObservation,
  type LimitInput,
} from './usage-readers.js'
import type { Outbox } from './outbox.js'
import type { DaemonApi } from './api.js'

export type UsageCaptureEntry = {
  nativeRef: string | null
  launch: {
    command: string[]
    accountRef?: string | null
    usageAccount?: string | null
  } | null
}

export type UsageCaptureState = {
  running: Promise<void> | null
  transcriptPath: string | null
  posted: number
}

export type UsageCaptureDeps = {
  api: Pick<DaemonApi, 'session' | 'usageTrackingEnabled'> | null
  outbox: Pick<Outbox, 'enqueue'>
  homeDir: string
  machineId: string
  log: (message: string) => void
}

export async function captureUsage(input: {
  deps: UsageCaptureDeps
  entry: UsageCaptureEntry
  executionId: string | null
  state: UsageCaptureState
  session?: Pick<AgentSession, 'projectId' | 'identity'> | null
  label?: string
}): Promise<void> {
  const { deps, entry, executionId, state } = input
  if (!executionId) return
  try {
    const session =
      input.session ?? (await deps.api?.session(executionId)) ?? null
    if (!session?.projectId) return
    if (!(await usageTrackingEnabled(deps.api, session.projectId))) return

    const identity = identifySession(entry)
    if (!identity) return

    const isCodex =
      identity.harness === 'codex' || identity.harness === 'codex-cli'
    const isClaude =
      identity.harness === 'claude' || identity.harness === 'claude-code'
    if (!isCodex && !isClaude) return

    state.transcriptPath ??= await findTranscript(
      deps.homeDir,
      identity.harness,
      identity.nativeSessionId
    )
    const transcriptPath = state.transcriptPath
    if (!transcriptPath) return

    const content = await readFile(transcriptPath, 'utf8').catch(() => null)
    if (!content) return

    const fingerprint = buildFingerprint(
      deps.machineId,
      identity.harness,
      dirname(transcriptPath)
    )

    let observations: HistoryUsageObservation[] = []
    let limits: LimitInput[] = []

    if (isCodex) {
      const parsed = readCodexRollout(content, {
        sessionId: identity.nativeSessionId,
        fallbackModel: session.identity.model.value ?? undefined,
        machineId: deps.machineId,
        accountRef:
          entry.launch?.accountRef ?? entry.launch?.usageAccount ?? 'codex',
        fingerprint,
        harnessKey: 'codex',
      })
      observations = parsed.observations
      limits = parsed.limits
    } else if (isClaude) {
      const parsed = readClaudeSession(content, {
        sessionId: identity.nativeSessionId,
        fingerprint,
        harnessKey: 'claude-code',
      })
      observations = parsed.observations
    }

    const fresh = observations.slice(state.posted)
    if (fresh.length > 0) {
      const lastEventId = fresh[fresh.length - 1]!.sourceEventId
      const lastSha1 = createHash('sha1').update(lastEventId).digest('hex')
      const chunks: HistoryUsageObservation[][] = []
      for (let i = 0; i < fresh.length; i += 500)
        chunks.push(fresh.slice(i, i + 500))
      const baseKey = `usage:${executionId}:${lastSha1}`
      for (let k = 0; k < chunks.length; k++) {
        const key = chunks.length > 1 ? `${baseKey}#${k + 1}` : baseKey
        await deps.outbox.enqueue(key, executionId, {
          kind: 'usage',
          body: { observations: chunks[k] },
        })
      }
      state.posted = observations.length
    }

    if (limits.length > 0) {
      const observedAt = limits[0]!.observedAt
      const limitKey = `limits:${deps.machineId}:${observedAt}`
      await deps.outbox.enqueue(limitKey, executionId, {
        kind: 'limits',
        body: { snapshots: limits },
      })
    }
  } catch (error) {
    deps.log(`usage capture failed for ${input.label ?? entry.nativeRef ?? executionId}: ${String(error)}`)
  }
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

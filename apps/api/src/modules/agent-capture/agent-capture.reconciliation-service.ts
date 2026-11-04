import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './agent-capture.repository.js'

type ReconciliationExecution = {
  id: string
  runId: string
  harnessSessionId: string | null
  sourceRef: string | null
  startedAt: bigint | number | null
  finishedAt: bigint | number | null
}

function timestamp(value: bigint | number | null) {
  return typeof value === 'number'
    ? Number.isFinite(value)
      ? BigInt(Math.trunc(value))
      : null
    : value
}

function later(left: bigint | null, right: bigint | null) {
  if (left === null) return right
  if (right === null) return left
  return left > right ? left : right
}

function earlier(left: bigint | null, right: bigint | null) {
  if (left === null) return right
  if (right === null) return left
  return left < right ? left : right
}

async function reconcile(tenantId: string, execution: ReconciliationExecution) {
  const session = execution.harnessSessionId
    ? await repository.findSession(tenantId, execution.harnessSessionId)
    : execution.sourceRef
      ? await repository.findSessionBySourceRef(tenantId, execution.sourceRef)
      : null
  if (!session) return

  const transcriptRows = await repository.listUnlinkedTranscriptsForSession(
    tenantId,
    session.id
  )
  for (const transcript of transcriptRows) {
    if (transcript.scope === 'session') {
      if (
        !execution.harnessSessionId ||
        execution.harnessSessionId !== session.id
      )
        continue
      const startedAt = later(
        transcript.startedAt,
        timestamp(execution.startedAt)
      )
      const endedAt = earlier(
        transcript.endedAt,
        timestamp(execution.finishedAt)
      )
      if (startedAt !== null && endedAt !== null && endedAt < startedAt)
        continue
      await repository.upsertTranscriptSegment({
        id: generateId('agentTranscriptSegment'),
        tenantId,
        transcriptId: transcript.id,
        runId: execution.runId,
        executionId: execution.id,
        startedAt,
        endedAt,
        timestamp: toDbUnixSeconds(nowUnixSeconds()),
      })
      continue
    }

    if (
      !execution.sourceRef ||
      session.sourceRef !== execution.sourceRef ||
      transcript.sourceSessionRef !== execution.sourceRef ||
      (transcript.runId !== null && transcript.runId !== execution.runId)
    )
      continue
    await repository.updateTranscript(tenantId, transcript.id, {
      runId: execution.runId,
      executionId: execution.id,
      updatedAt: toDbUnixSeconds(nowUnixSeconds()),
    })
  }

  if (!execution.sourceRef || session.sourceRef !== execution.sourceRef) return
  const traceRows = await repository.listUnlinkedTracesForSession(
    tenantId,
    session.id
  )
  for (const trace of traceRows) {
    if (trace.runId !== null && trace.runId !== execution.runId) continue
    await repository.updateTrace(tenantId, trace.id, {
      runId: execution.runId,
      executionId: execution.id,
      updatedAt: toDbUnixSeconds(nowUnixSeconds()),
    })
  }
}

/**
 * Connects early out-of-band captures to their registered execution. Session
 * transcripts remain one artifact and receive time-bounded Run segments.
 */
export async function reconcileExecutionArtifacts(
  tenantId: string,
  execution: ReconciliationExecution
) {
  try {
    await reconcile(tenantId, execution)
  } catch {
    console.error('projects.agent_capture.reconciliation_failed')
  }
}

import {
  agentArtifactCaptureInitResultSchema,
  agentTraceArtifactMetadataSchema,
  agentTranscriptMetadataSchema,
  type AgentArtifactCaptureFinalizeInput,
  type AgentArtifactCaptureInitInput,
} from '@876/projects/contracts'

import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { resolveEnabledTenant } from '../delivery/delivery.service.js'
import { ensurePolicy } from '../delivery/delivery.policy-repository.js'
import { providers } from '../../providers/index.js'
import * as projects from '../projects/index.js'
import * as repository from './agent-capture.repository.js'
import { SOURCE_APP_ID, storage } from './agent-capture.storage.js'

const REDACTION_RULES_VERSION = 'v1'
const TRANSCRIPT_MAX_BYTES = 50 * 1024 * 1024
const TRACE_MAX_BYTES = 25 * 1024 * 1024

type CaptureInitResult = {
  object: 'projects.agent-artifact-capture'
  captureId: string | null
  status:
    | 'disabled'
    | 'metadata-only'
    | 'uploading'
    | 'captured'
    | 'incomplete'
    | 'failed'
  upload: {
    sessionId: string
    fileId: string
    uploadUrl: string
    method: 'PUT'
    headers: Record<string, string>
  } | null
}

function failure<T>(error: ProjectsError): ServiceResult<T> {
  return { data: null, error }
}

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

function result(
  captureId: string | null,
  status: CaptureInitResult['status'],
  upload: CaptureInitResult['upload'] = null
): CaptureInitResult {
  return agentArtifactCaptureInitResultSchema.parse({
    object: 'projects.agent-artifact-capture',
    captureId,
    status,
    upload,
  })
}

async function resolveCaptureContext(
  organizationId: string,
  input: AgentArtifactCaptureInitInput
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }

  const session = await repository.findSession(
    tenant.data.id,
    input.harnessSessionId
  )
  if (!session)
    return {
      data: null,
      error: getError('projects/harness-session-not-found'),
    }

  const execution = input.executionId
    ? await repository.findExecution(tenant.data.id, input.executionId)
    : input.scope !== 'session' && input.sourceSessionRef
      ? await repository.findExecutionBySourceRef(
          tenant.data.id,
          input.sourceSessionRef
        )
      : null
  if (input.executionId && !execution)
    return { data: null, error: getError('projects/execution-not-found') }

  const runId =
    input.runId ??
    (input.scope === 'session' ? null : (execution?.runId ?? null))
  const run = runId ? await repository.findRun(tenant.data.id, runId) : null
  if (runId && !run)
    return {
      data: null,
      error: getError('projects/run-not-found'),
    }

  if (
    execution &&
    ((runId && execution.runId !== runId) ||
      (execution.harnessSessionId &&
        execution.harnessSessionId !== input.harnessSessionId))
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'The execution does not belong to this capture session and Run.',
      }),
    }

  if (
    session.projectId &&
    run?.projectId &&
    session.projectId !== run.projectId
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'The Run belongs to a different Project than the capture session.',
      }),
    }

  const projectId = session.projectId ?? run?.projectId
  if (!projectId)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'Transcript capture requires a session linked to a Project or Run.',
      }),
    }

  const project = await projects.resolveProject(tenant.data.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const timestamp = now()
  const policy = await ensurePolicy({
    id: generateId('developmentTrackingPolicy'),
    tenantId: tenant.data.id,
    projectId: project.id,
    timestamp,
  })

  return {
    data: {
      tenantId: tenant.data.id,
      organizationId,
      session,
      run,
      execution,
      projectId: project.id,
      policy,
    },
    error: null,
  }
}

function policyMode(
  input: AgentArtifactCaptureInitInput,
  policy: { transcriptCapture: string; traceCapture: string }
) {
  return input.kind === 'transcript'
    ? policy.transcriptCapture
    : policy.traceCapture
}

function captureDisabled(
  input: AgentArtifactCaptureInitInput,
  policy: { captureMainAgent: boolean; captureSubagents: boolean }
) {
  return input.scope === 'subagent'
    ? !policy.captureSubagents
    : !policy.captureMainAgent
}

function captureFilename(input: AgentArtifactCaptureInitInput) {
  if (input.kind === 'trace') return 'agent-trace.ndjson'
  return input.mimeType === 'application/gzip'
    ? 'agent-transcript.jsonl.gz'
    : 'agent-transcript.jsonl'
}

function transcriptRunId(input: AgentArtifactCaptureInitInput) {
  return input.kind === 'transcript' && input.scope === 'session'
    ? null
    : (input.runId ?? null)
}

async function associateTranscriptRun(
  tenantId: string,
  transcriptId: string,
  input: AgentArtifactCaptureInitInput
) {
  if (input.kind !== 'transcript' || input.scope !== 'session' || !input.runId)
    return
  const timestamp = now()
  await repository.upsertTranscriptSegment({
    id: generateId('agentTranscriptSegment'),
    tenantId,
    transcriptId,
    runId: input.runId,
    executionId: input.executionId ?? null,
    startedAt: input.startedAt == null ? null : BigInt(input.startedAt),
    endedAt: input.endedAt == null ? null : BigInt(input.endedAt),
    timestamp,
  })
}

function failureCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error
    ? String(error.code)
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 80)
    : 'storage-upload-init-failed'
}

function metadataOnly(
  input: AgentArtifactCaptureInitInput,
  context: NonNullable<
    Awaited<ReturnType<typeof resolveCaptureContext>>['data']
  >
) {
  const timestamp = now()
  const captureKey = input.idempotencyKey
  if (input.kind === 'transcript')
    return repository.createTranscript({
      id: generateId('agentTranscript'),
      tenantId: context.tenantId,
      harnessSessionId: input.harnessSessionId,
      executionId: input.executionId ?? null,
      runId: transcriptRunId(input),
      captureKey,
      chunkIndex: input.chunkIndex ?? 0,
      scope: input.scope,
      sourceAgentId: input.sourceAgentId ?? null,
      sourceSessionRef: input.sourceSessionRef ?? null,
      storageUploadSessionId: null,
      fileId: null,
      format: input.format,
      mimeType: input.mimeType,
      sourceFormatVersion:
        input.kind === 'transcript'
          ? (input.sourceFormatVersion ?? null)
          : null,
      encoding: 'identity',
      messageCount: input.kind === 'transcript' ? (input.messageCount ?? 0) : 0,
      byteSize: input.byteSize,
      capturePolicy: 'metadata-only',
      captureStatus: input.incomplete ? 'incomplete' : 'captured',
      redactionStatus: 'skipped',
      contentSha256: null,
      redactionRulesVersion: null,
      startedAt: input.startedAt == null ? null : BigInt(input.startedAt),
      endedAt: input.endedAt == null ? null : BigInt(input.endedAt),
      capturedAt: timestamp,
      failureCode: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    })

  return repository.createTrace({
    id: generateId('agentTraceArtifact'),
    tenantId: context.tenantId,
    harnessSessionId: input.harnessSessionId,
    executionId: input.executionId ?? null,
    runId: input.runId ?? null,
    captureKey,
    chunkIndex: input.chunkIndex ?? 0,
    storageUploadSessionId: null,
    fileId: null,
    format: 'ndjson',
    encoding: 'identity',
    eventCount: input.kind === 'trace' ? (input.eventCount ?? 0) : 0,
    byteSize: input.byteSize,
    capturePolicy: policyMode(input, context.policy),
    captureStatus: 'captured',
    redactionStatus: 'skipped',
    contentSha256: null,
    redactionRulesVersion: null,
    startedAt: input.startedAt == null ? null : BigInt(input.startedAt),
    endedAt: input.endedAt == null ? null : BigInt(input.endedAt),
    capturedAt: timestamp,
    failureCode: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
}

export async function initializeCapture(
  organizationId: string,
  input: AgentArtifactCaptureInitInput
): Promise<ServiceResult<CaptureInitResult>> {
  const context = await resolveCaptureContext(organizationId, input)
  if (context.error !== null) return failure(context.error)

  const captureInput = {
    ...input,
    runId:
      input.runId ??
      (input.scope === 'session'
        ? null
        : (context.data.execution?.runId ?? null)),
    executionId:
      input.executionId ??
      (input.scope === 'session' ? null : (context.data.execution?.id ?? null)),
  }

  const mode = policyMode(input, context.data.policy)
  if (mode === 'off' || captureDisabled(input, context.data.policy))
    return { data: result(null, 'disabled'), error: null }

  const timestamp = now()
  const captureKey = input.idempotencyKey
  const previous =
    input.kind === 'transcript'
      ? await repository.findTranscript(
          context.data.tenantId,
          input.harnessSessionId,
          captureKey
        )
      : await repository.findTrace(
          context.data.tenantId,
          input.harnessSessionId,
          captureKey
        )

  if (
    previous?.captureStatus === 'captured' ||
    previous?.captureStatus === 'incomplete'
  ) {
    if (input.kind === 'transcript')
      await associateTranscriptRun(
        context.data.tenantId,
        previous.id,
        captureInput
      )
    return {
      data: result(previous.id, previous.captureStatus),
      error: null,
    }
  }

  if (mode === 'metadata-only') {
    if (!previous) {
      const metadata = await metadataOnly(captureInput, context.data)
      if (input.kind === 'transcript')
        await associateTranscriptRun(
          context.data.tenantId,
          metadata.id,
          captureInput
        )
      return {
        data: result(metadata.id, 'metadata-only'),
        error: null,
      }
    }
    if (input.kind === 'transcript')
      await associateTranscriptRun(
        context.data.tenantId,
        previous.id,
        captureInput
      )
    return {
      data: result(previous.id, 'metadata-only'),
      error: null,
    }
  }

  if (input.kind === 'transcript') {
    const capabilities =
      await providers.runtimeFeatures.getCapabilities(organizationId)
    if (!capabilities.transcriptUpload) {
      return failure(
        getError('projects/capability-unavailable', {
          params: { capability: 'Session transcript upload' },
        })
      )
    }
  }

  if (mode === 'raw-restricted') {
    if (input.kind === 'transcript') {
      const row = previous
        ? await repository.updateTranscript(
            context.data.tenantId,
            previous.id,
            {
              captureStatus: 'failed',
              failureCode: 'raw-restricted-unavailable',
              updatedAt: timestamp,
            }
          )
        : await repository.createTranscript({
            id: generateId('agentTranscript'),
            tenantId: context.data.tenantId,
            harnessSessionId: input.harnessSessionId,
            executionId: captureInput.executionId ?? null,
            runId: transcriptRunId(captureInput),
            captureKey,
            chunkIndex: input.chunkIndex ?? 0,
            scope: input.scope,
            sourceAgentId: input.sourceAgentId ?? null,
            sourceSessionRef: input.sourceSessionRef ?? null,
            storageUploadSessionId: null,
            fileId: null,
            format: input.format,
            mimeType: input.mimeType,
            sourceFormatVersion: input.sourceFormatVersion ?? null,
            encoding: 'identity',
            messageCount: input.messageCount ?? 0,
            byteSize: input.byteSize,
            capturePolicy: mode,
            captureStatus: 'failed',
            redactionStatus: 'pending',
            contentSha256: input.contentSha256 ?? null,
            redactionRulesVersion: null,
            startedAt: input.startedAt == null ? null : BigInt(input.startedAt),
            endedAt: input.endedAt == null ? null : BigInt(input.endedAt),
            capturedAt: null,
            failureCode: 'raw-restricted-unavailable',
            createdAt: timestamp,
            updatedAt: timestamp,
          })
      return { data: result(row.id, 'failed'), error: null }
    }
    return { data: result(previous?.id ?? null, 'failed'), error: null }
  }

  if (!input.contentSha256 || input.byteSize <= 0)
    return failure(
      getError('projects/invalid-request', {
        description:
          'An uploaded artifact requires a content hash and non-empty bytes.',
      })
    )

  const maximum =
    input.kind === 'transcript' ? TRANSCRIPT_MAX_BYTES : TRACE_MAX_BYTES
  if (input.byteSize > maximum)
    return failure(
      getError('projects/invalid-request', {
        description: 'The capture artifact exceeds the configured size limit.',
      })
    )

  if (!context.data.session.userId)
    return failure(
      getError('projects/invalid-request', {
        description:
          'The capture session must identify its user for private Storage access.',
      })
    )

  if (previous?.fileId) {
    const removed = await storage().files.delete(previous.fileId, {
      sourceAppId: SOURCE_APP_ID,
      actorOrgId: organizationId,
    })
    if (
      removed.error !== null &&
      removed.error.code !== 'storage/file-not-found'
    ) {
      const updates = {
        captureStatus: 'failed',
        failureCode: 'storage-retry-cleanup-failed',
        updatedAt: timestamp,
      }
      if (input.kind === 'transcript')
        await repository.updateTranscript(
          context.data.tenantId,
          previous.id,
          updates
        )
      else
        await repository.updateTrace(
          context.data.tenantId,
          previous.id,
          updates
        )
      return { data: result(previous.id, 'failed'), error: null }
    }
  }

  const id =
    previous?.id ??
    generateId(
      input.kind === 'transcript' ? 'agentTranscript' : 'agentTraceArtifact'
    )
  const initial = {
    tenantId: context.data.tenantId,
    harnessSessionId: input.harnessSessionId,
    executionId: captureInput.executionId ?? null,
    runId: transcriptRunId(captureInput),
    captureKey,
    chunkIndex: input.chunkIndex ?? 0,
    storageUploadSessionId: null,
    fileId: null,
    format: input.format,
    encoding: 'identity',
    byteSize: input.byteSize,
    capturePolicy: mode,
    captureStatus: 'pending',
    redactionStatus: 'pending',
    contentSha256: input.contentSha256,
    redactionRulesVersion: REDACTION_RULES_VERSION,
    startedAt: input.startedAt == null ? null : BigInt(input.startedAt),
    endedAt: input.endedAt == null ? null : BigInt(input.endedAt),
    capturedAt: null,
    failureCode: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  }

  if (!previous) {
    if (input.kind === 'transcript')
      await repository.createTranscript({
        ...initial,
        id,
        scope: input.scope,
        sourceAgentId: input.sourceAgentId ?? null,
        sourceSessionRef: input.sourceSessionRef ?? null,
        mimeType: input.mimeType,
        sourceFormatVersion: input.sourceFormatVersion ?? null,
        messageCount: input.messageCount ?? 0,
      })
    else
      await repository.createTrace({
        ...initial,
        id,
        eventCount: input.eventCount ?? 0,
      })
  } else if (input.kind === 'transcript') {
    await repository.updateTranscript(context.data.tenantId, id, {
      captureKey,
      chunkIndex: input.chunkIndex ?? 0,
      runId: transcriptRunId(captureInput),
      scope: input.scope,
      sourceAgentId: input.sourceAgentId ?? null,
      sourceSessionRef: input.sourceSessionRef ?? null,
      storageUploadSessionId: null,
      fileId: null,
      format: input.format,
      mimeType: input.mimeType,
      sourceFormatVersion: input.sourceFormatVersion ?? null,
      encoding: 'identity',
      messageCount: input.messageCount ?? 0,
      byteSize: input.byteSize,
      capturePolicy: mode,
      captureStatus: 'pending',
      redactionStatus: 'pending',
      contentSha256: input.contentSha256,
      redactionRulesVersion: REDACTION_RULES_VERSION,
      startedAt: input.startedAt == null ? null : BigInt(input.startedAt),
      endedAt: input.endedAt == null ? null : BigInt(input.endedAt),
      capturedAt: null,
      failureCode: null,
      updatedAt: timestamp,
    })
  } else {
    await repository.updateTrace(context.data.tenantId, id, {
      captureKey,
      chunkIndex: input.chunkIndex ?? 0,
      storageUploadSessionId: null,
      fileId: null,
      format: 'ndjson',
      encoding: 'identity',
      eventCount: input.eventCount ?? 0,
      byteSize: input.byteSize,
      capturePolicy: mode,
      captureStatus: 'pending',
      redactionStatus: 'pending',
      contentSha256: input.contentSha256,
      redactionRulesVersion: REDACTION_RULES_VERSION,
      startedAt: input.startedAt == null ? null : BigInt(input.startedAt),
      endedAt: input.endedAt == null ? null : BigInt(input.endedAt),
      capturedAt: null,
      failureCode: null,
      updatedAt: timestamp,
    })
  }

  if (input.kind === 'transcript')
    await associateTranscriptRun(context.data.tenantId, id, captureInput)

  const started = await storage().uploads.create({
    route_key: 'projects.agentArtifact',
    owner_type: 'organization',
    owner_id: organizationId,
    actor_user_id: context.data.session.userId,
    source_app_id: SOURCE_APP_ID,
    file_name: captureFilename(input),
    content_type: input.mimeType,
    size_bytes: input.byteSize,
  })

  if (started.error !== null) {
    const code = failureCode(started.error)
    if (input.kind === 'transcript')
      await repository.updateTranscript(context.data.tenantId, id, {
        captureStatus: 'failed',
        failureCode: 'storage-upload-init-failed',
        updatedAt: now(),
      })
    else
      await repository.updateTrace(context.data.tenantId, id, {
        captureStatus: 'failed',
        failureCode: 'storage-upload-init-failed',
        updatedAt: now(),
      })
    console.error(`projects.agent_capture.storage_init_failed code=${code}`)
    return { data: result(id, 'failed'), error: null }
  }

  if (input.kind === 'transcript')
    await repository.updateTranscript(context.data.tenantId, id, {
      fileId: started.data.file_id,
      storageUploadSessionId: started.data.id,
      captureStatus: 'uploading',
      updatedAt: now(),
    })
  else
    await repository.updateTrace(context.data.tenantId, id, {
      fileId: started.data.file_id,
      storageUploadSessionId: started.data.id,
      captureStatus: 'uploading',
      updatedAt: now(),
    })

  return {
    data: result(id, 'uploading', {
      sessionId: started.data.id,
      fileId: started.data.file_id,
      uploadUrl: started.data.upload_url,
      method: started.data.method,
      headers: started.data.headers,
    }),
    error: null,
  }
}

export async function finalizeCapture(
  organizationId: string,
  captureId: string,
  input: AgentArtifactCaptureFinalizeInput
): Promise<
  ServiceResult<{
    captureId: string
    status: 'captured' | 'failed' | 'incomplete'
  }>
> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return failure(tenant.error)

  const transcript = await repository.findTranscriptById(
    tenant.data.id,
    captureId
  )
  const trace = transcript
    ? null
    : await repository.findTraceById(tenant.data.id, captureId)
  const record = transcript ?? trace
  if (!record)
    return failure(
      getError('projects/invalid-request', {
        description: 'The requested capture does not exist.',
      })
    )

  if (transcript) {
    const capabilities =
      await providers.runtimeFeatures.getCapabilities(organizationId)
    if (!capabilities.transcriptUpload) {
      return failure(
        getError('projects/capability-unavailable', {
          params: { capability: 'Session transcript upload' },
        })
      )
    }
  }

  if (
    record.captureStatus === 'captured' ||
    record.captureStatus === 'incomplete'
  )
    return {
      data: { captureId, status: record.captureStatus },
      error: null,
    }

  if (
    record.captureStatus !== 'uploading' ||
    !record.storageUploadSessionId ||
    !record.fileId
  )
    return failure(
      getError('projects/invalid-request', {
        description: 'The capture is not ready to finalize.',
      })
    )

  if (
    input.redactionStatus !== 'redacted' ||
    (record.capturePolicy !== 'redacted' &&
      record.capturePolicy !== 'lifecycle' &&
      record.capturePolicy !== 'tool-metadata' &&
      record.capturePolicy !== 'full-redacted') ||
    record.contentSha256 !== input.contentSha256 ||
    record.byteSize !== input.byteSize
  )
    return failure(
      getError('projects/invalid-request', {
        description:
          'Capture finalization does not match the redacted upload metadata.',
      })
    )

  const completed = await storage().uploads.complete(
    record.storageUploadSessionId
  )
  if (completed.error !== null || completed.data.id !== record.fileId) {
    if (transcript)
      await repository.updateTranscript(tenant.data.id, captureId, {
        captureStatus: 'failed',
        failureCode: 'storage-upload-finalize-failed',
        updatedAt: now(),
      })
    else
      await repository.updateTrace(tenant.data.id, captureId, {
        captureStatus: 'failed',
        failureCode: 'storage-upload-finalize-failed',
        updatedAt: now(),
      })
    return { data: { captureId, status: 'failed' }, error: null }
  }

  const timestamp = now()
  const finalStatus = input.incomplete ? 'incomplete' : 'captured'
  const common = {
    captureStatus: finalStatus,
    redactionStatus: input.redactionStatus,
    contentSha256: input.contentSha256,
    redactionRulesVersion:
      input.redactionRulesVersion ?? REDACTION_RULES_VERSION,
    capturedAt: timestamp,
    failureCode: null,
    updatedAt: timestamp,
  }
  if (transcript)
    await repository.updateTranscript(tenant.data.id, captureId, {
      ...common,
      messageCount: input.messageCount ?? transcript.messageCount,
    })
  else
    await repository.updateTrace(tenant.data.id, captureId, {
      ...common,
      eventCount: input.eventCount ?? trace?.eventCount ?? 0,
    })

  return { data: { captureId, status: finalStatus }, error: null }
}

export async function failCapture(
  organizationId: string,
  captureId: string,
  input: { failureCode: string }
): Promise<
  ServiceResult<{
    captureId: string
    status: 'failed'
  }>
> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return failure(tenant.error)

  const transcript = await repository.findTranscriptById(
    tenant.data.id,
    captureId
  )
  const trace = transcript
    ? null
    : await repository.findTraceById(tenant.data.id, captureId)
  const record = transcript ?? trace
  if (!record)
    return failure(
      getError('projects/invalid-request', {
        description: 'The requested capture does not exist.',
      })
    )

  if (record.captureStatus === 'failed')
    return { data: { captureId, status: 'failed' }, error: null }
  if (!['pending', 'uploading'].includes(record.captureStatus))
    return failure(
      getError('projects/invalid-request', {
        description: 'Only an unfinished capture can be marked failed.',
      })
    )

  const update = {
    captureStatus: 'failed',
    failureCode: input.failureCode,
    updatedAt: now(),
  }
  if (transcript)
    await repository.updateTranscript(tenant.data.id, captureId, update)
  else await repository.updateTrace(tenant.data.id, captureId, update)

  return { data: { captureId, status: 'failed' }, error: null }
}

export async function listRunTranscripts(
  organizationId: string,
  runId: string
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return failure(tenant.error)
  const run = await repository.findRun(tenant.data.id, runId)
  if (!run) return failure(getError('projects/run-not-found'))
  const rows = await repository.listTranscriptsForRun(
    tenant.data.id,
    runId,
    100
  )
  return {
    data: rows.map((row) =>
      agentTranscriptMetadataSchema.parse({
        object: 'projects.agent-transcript',
        id: row.id,
        harnessSessionId: row.harnessSessionId,
        executionId: row.executionId ?? row.segments[0]?.executionId ?? null,
        runId: row.runId ?? runId,
        chunkIndex: row.chunkIndex,
        scope: row.scope,
        sourceAgentId: row.sourceAgentId,
        sourceSessionRef: row.sourceSessionRef,
        harnessKey: row.harnessSession?.harnessKey ?? null,
        harnessVersion: row.harnessSession?.harnessVersion ?? null,
        modelKey:
          row.execution?.modelKey ??
          row.segments[0]?.execution?.modelKey ??
          null,
        format: row.format,
        mimeType: row.mimeType,
        sourceFormatVersion: row.sourceFormatVersion,
        encoding: row.encoding,
        messageCount: row.messageCount,
        byteSize: row.byteSize,
        capturePolicy: row.capturePolicy,
        captureStatus: row.captureStatus,
        redactionStatus: row.redactionStatus,
        startedAt: nullableFromDbUnixSeconds(row.startedAt),
        endedAt: nullableFromDbUnixSeconds(row.endedAt),
        capturedAt: nullableFromDbUnixSeconds(row.capturedAt),
        failureCode: row.failureCode,
        createdAt: fromDbUnixSeconds(row.createdAt),
        updatedAt: fromDbUnixSeconds(row.updatedAt),
      })
    ),
    error: null,
  } as const
}

export async function listRunTraces(organizationId: string, runId: string) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return failure(tenant.error)
  const run = await repository.findRun(tenant.data.id, runId)
  if (!run) return failure(getError('projects/run-not-found'))
  const rows = await repository.listTracesForRun(tenant.data.id, runId, 100)
  return {
    data: rows.map((row) =>
      agentTraceArtifactMetadataSchema.parse({
        object: 'projects.agent-trace-artifact',
        id: row.id,
        harnessSessionId: row.harnessSessionId,
        executionId: row.executionId,
        runId: row.runId,
        chunkIndex: row.chunkIndex,
        harnessKey: row.harnessSession?.harnessKey ?? null,
        harnessVersion: row.harnessSession?.harnessVersion ?? null,
        modelKey: row.execution?.modelKey ?? null,
        format: 'ndjson',
        encoding: row.encoding,
        eventCount: row.eventCount,
        byteSize: row.byteSize,
        capturePolicy: row.capturePolicy,
        captureStatus: row.captureStatus,
        redactionStatus: row.redactionStatus,
        startedAt: nullableFromDbUnixSeconds(row.startedAt),
        endedAt: nullableFromDbUnixSeconds(row.endedAt),
        capturedAt: nullableFromDbUnixSeconds(row.capturedAt),
        failureCode: row.failureCode,
        createdAt: fromDbUnixSeconds(row.createdAt),
        updatedAt: fromDbUnixSeconds(row.updatedAt),
      })
    ),
    error: null,
  } as const
}

export { expireAgentArtifacts } from './agent-capture.retention-service.js'

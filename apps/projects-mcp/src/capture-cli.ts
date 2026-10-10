import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { appendFile, stat } from 'node:fs/promises'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import { ConfigError, loadCaptureConfig } from './config.js'
import { createCaptureProjectsOperatorClient } from './server.js'
import {
  createCaptureState,
  loadCaptureState,
  listCaptureStates,
  saveCaptureState,
  traceBundlePath,
  transcriptPathKey,
  type CachedCapturePolicy,
  type CaptureState,
} from './capture/capture-state.js'
import {
  normalizeClaudeCodeHook,
  normalizeCodexHook,
  normalizeCursorHook,
} from './capture/hook-normalizers.js'
import {
  inspectTranscript,
  readTranscriptChunk,
  transcriptCheckpointIsCurrent,
  TRANSCRIPT_MAX_BYTES,
} from './capture/transcript-reader.js'
import {
  REDACTION_RULES_VERSION,
  redactTranscript,
} from './capture/transcript-redactor.js'
import { serializeTraceEvent, toTraceEvent } from './capture/trace-writer.js'
import type { CaptureHookEvent } from './capture/types.js'
import { refreshSessionPresence } from './capture/session-presence.js'

const POLICY_CACHE_SECONDS = 60
const CHECKPOINT_SECONDS = 60
const TRACE_MAX_BYTES = 25 * 1024 * 1024

class CaptureFailure extends Error {
  constructor(readonly code: string) {
    super(code)
    this.name = 'CaptureFailure'
  }
}

type RuntimeConfig = ReturnType<typeof loadCaptureConfig>

function safeId(value: string | undefined) {
  return value?.trim() || undefined
}

function projectIdFromEnv() {
  return safeId(process.env.PROJECTS_PROJECT_ID)
}

function runIdFromEnv() {
  return safeId(process.env.PROJECTS_RUN_ID)
}

function executionIdFromEnv() {
  return safeId(process.env.PROJECTS_EXECUTION_ID)
}

function safeErrorCode(error: unknown) {
  if (error instanceof CaptureFailure) return error.code
  return 'capture-failed'
}

async function markCaptureFailed(
  client: ProjectsOperatorClient,
  config: RuntimeConfig,
  captureId: string,
  error: unknown
) {
  try {
    await client.delivery.agentArtifacts.fail(
      config.organizationId,
      captureId,
      {
        failureCode: safeErrorCode(error),
      }
    )
  } catch {
    // Capture failure reporting is best-effort and must not affect the Run.
  }
}

async function readStdinJson(): Promise<Record<string, unknown>> {
  let text = ''
  for await (const chunk of process.stdin) {
    text += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
    if (text.length > 1024 * 1024)
      throw new CaptureFailure('hook-input-too-large')
  }
  const value: unknown = JSON.parse(text)
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new CaptureFailure('invalid-hook-input')
  return value as Record<string, unknown>
}

function normalize(
  harness: string,
  payload: Record<string, unknown>,
  override?: string
) {
  if (harness === 'claude-code') return normalizeClaudeCodeHook(payload)
  if (harness === 'codex-cli' || harness === 'codex')
    return normalizeCodexHook(payload)
  if (harness === 'cursor') return normalizeCursorHook(payload)
  if (override) return normalizeCursorHook({ ...payload, event: override })
  return null
}

function sourceRef(event: CaptureHookEvent, agentKey?: string) {
  return agentKey
    ? `${event.harness}:${event.nativeSessionId}:agent:${agentKey}`
    : `${event.harness}:${event.nativeSessionId}`
}

async function ensureState(
  client: ProjectsOperatorClient,
  config: RuntimeConfig,
  event: CaptureHookEvent,
  child = false
): Promise<CaptureState> {
  const agentId = child ? event.nativeAgentId : undefined
  const localAgentKey = child
    ? (agentId ??
      (event.agentTranscriptPath
        ? `path-${createHash('sha256')
            .update(event.agentTranscriptPath)
            .digest('hex')}`
        : undefined))
    : undefined
  if (child && !localAgentKey) throw new CaptureFailure('subagent-id-missing')

  const existing = await loadCaptureState(
    config.organizationId,
    event.harness,
    event.nativeSessionId,
    agentId,
    localAgentKey
  )
  if (existing) {
    const presence = await refreshSessionPresence(
      client,
      existing,
      event,
      config.defaultUserId
    )
    if (presence.error)
      throw new CaptureFailure('session-presence-refresh-failed')
    const currentRunId = runIdFromEnv()
    const currentExecutionId = child ? null : (executionIdFromEnv() ?? null)
    let changed = presence.refreshed
    if (currentRunId && currentRunId !== existing.runId) {
      existing.runId = currentRunId
      changed = true
    }
    if (currentExecutionId !== existing.executionId) {
      existing.executionId = currentExecutionId
      changed = true
    }
    if (changed) await saveCaptureState(existing)
    return existing
  }

  let parentProjectsHarnessSessionId: string | null = null
  if (child) {
    const parent = await loadCaptureState(
      config.organizationId,
      event.harness,
      event.nativeSessionId
    )
    if (parent) parentProjectsHarnessSessionId = parent.projectsHarnessSessionId
  }

  const projectId = projectIdFromEnv()
  const runId = runIdFromEnv()
  const sessionInput = {
    ...(projectId ? { projectId } : {}),
    ...(config.defaultUserId ? { userId: config.defaultUserId } : {}),
    harnessKey: event.harness,
    harnessVersion: safeId(process.env.PROJECTS_HARNESS_VERSION) ?? null,
    clientName: '876-projects-capture',
    clientVersion: '1',
    externalSessionId: child
      ? `${event.nativeSessionId}:${localAgentKey}`
      : event.nativeSessionId,
    sourceRef: sourceRef(event, localAgentKey),
    parentSessionId: parentProjectsHarnessSessionId,
    startedAt: event.timestamp,
    metadata: {
      ...(event.model ? { model: event.model } : {}),
      ...(agentId ? { sourceAgentId: agentId } : {}),
      captureManaged: true,
    },
  }

  const created = await client.delivery.captureRuntime.createOrResumeSession(
    config.organizationId,
    sessionInput
  )
  if (created.error !== null)
    throw new CaptureFailure('session-register-failed')

  const state = createCaptureState({
    organizationId: config.organizationId,
    harness: event.harness,
    nativeSessionId: event.nativeSessionId,
    ...(agentId ? { nativeAgentId: agentId } : {}),
    ...(localAgentKey ? { localAgentKey } : {}),
    projectsHarnessSessionId: created.data.id,
    projectId: created.data.projectId,
    startedAt: event.timestamp,
    parentProjectsHarnessSessionId,
    sourceRef: sourceRef(event, localAgentKey),
    runId,
    executionId: child ? null : executionIdFromEnv(),
  })
  await saveCaptureState(state)
  return state
}

async function currentPolicy(
  client: ProjectsOperatorClient,
  config: RuntimeConfig,
  state: CaptureState,
  at: number
): Promise<CachedCapturePolicy | null> {
  if (
    state.policy &&
    state.policyFetchedAt !== null &&
    at - state.policyFetchedAt < POLICY_CACHE_SECONDS
  )
    return state.policy

  const projectId = state.projectId ?? projectIdFromEnv()
  if (!projectId) return null

  const policy = await client.delivery.captureRuntime.retrievePolicy(
    config.organizationId,
    projectId
  )
  if (policy.error !== null) {
    if (state.policy) return state.policy
    throw new CaptureFailure('policy-read-failed')
  }
  state.policy = {
    transcriptCapture: policy.data.transcriptCapture,
    traceCapture: policy.data.traceCapture,
    captureMainAgent: policy.data.captureMainAgent,
    captureSubagents: policy.data.captureSubagents,
    captureToolPayloads: policy.data.captureToolPayloads,
  }
  state.policyFetchedAt = at
  await saveCaptureState(state)
  return state.policy
}

function transcriptMimeType(format: 'jsonl' | 'text') {
  return format === 'jsonl' ? 'application/x-ndjson' : 'text/plain'
}

function captureScope(event: CaptureHookEvent, child: boolean) {
  return child ? ('subagent' as const) : ('session' as const)
}

async function uploadBytes(
  client: ProjectsOperatorClient,
  config: RuntimeConfig,
  state: CaptureState,
  input: {
    kind: 'transcript' | 'trace'
    scope: 'session' | 'execution' | 'subagent'
    sourceAgentId?: string
    chunkIndex: number
    format: string
    mimeType: string
    byteSize: number
    contentSha256: string | null
    incomplete: boolean
    messageCount?: number
    eventCount?: number
    startedAt: number | null
    endedAt: number | null
    sourceFormatVersion?: string | null
  },
  bytes: Uint8Array | null
) {
  const contentKey =
    input.contentSha256 ??
    `metadata:${input.byteSize}:${input.startedAt ?? 0}:${input.endedAt ?? 0}`
  const idempotencyKey = [
    input.kind,
    input.scope,
    input.sourceAgentId ?? 'main',
    String(input.chunkIndex),
    contentKey,
  ].join(':')

  const sharedInput = {
    harnessSessionId: state.projectsHarnessSessionId,
    runId: state.runId,
    executionId: state.executionId,
    sourceAgentId: input.sourceAgentId ?? null,
    sourceSessionRef: state.sourceRef,
    scope: input.scope,
    idempotencyKey,
    chunkIndex: input.chunkIndex,
    mimeType: input.mimeType,
    byteSize: input.byteSize,
    incomplete: input.incomplete,
    contentSha256: input.contentSha256,
    startedAt: input.startedAt,
    endedAt: input.endedAt,
  }
  const captureInput =
    input.kind === 'trace'
      ? {
          ...sharedInput,
          kind: 'trace' as const,
          format: 'ndjson' as const,
          eventCount: input.eventCount,
        }
      : {
          ...sharedInput,
          kind: 'transcript' as const,
          format: input.format,
          sourceFormatVersion: input.sourceFormatVersion ?? null,
          messageCount: input.messageCount,
        }
  const initialized = await client.delivery.agentArtifacts.initialize(
    config.organizationId,
    captureInput
  )
  if (initialized.error !== null)
    throw new CaptureFailure('capture-init-failed')
  if (initialized.data.status !== 'uploading') return initialized.data.status
  if (!bytes || !initialized.data.upload || !initialized.data.captureId) {
    if (initialized.data.captureId)
      await markCaptureFailed(
        client,
        config,
        initialized.data.captureId,
        new CaptureFailure('capture-upload-target-missing')
      )
    throw new CaptureFailure('capture-upload-target-missing')
  }

  const upload = initialized.data.upload
  try {
    const response = await fetch(upload.uploadUrl, {
      method: upload.method,
      headers: upload.headers,
      body: new Uint8Array(bytes),
      redirect: 'error',
    })
    if (!response.ok) throw new CaptureFailure('storage-upload-failed')

    const finalized = await client.delivery.agentArtifacts.finalize(
      config.organizationId,
      initialized.data.captureId,
      {
        contentSha256: input.contentSha256 ?? '',
        byteSize: input.byteSize,
        ...(input.messageCount !== undefined
          ? { messageCount: input.messageCount }
          : {}),
        ...(input.eventCount !== undefined
          ? { eventCount: input.eventCount }
          : {}),
        redactionStatus: 'redacted',
        redactionRulesVersion: REDACTION_RULES_VERSION,
        incomplete: input.incomplete,
      }
    )
    if (finalized.error !== null)
      throw new CaptureFailure('capture-finalize-failed')
    return finalized.data.status
  } catch (error) {
    await markCaptureFailed(client, config, initialized.data.captureId, error)
    throw error
  }
}

async function captureTranscript(
  client: ProjectsOperatorClient,
  config: RuntimeConfig,
  state: CaptureState,
  event: CaptureHookEvent,
  transcriptPath: string,
  child: boolean,
  mode: CachedCapturePolicy['transcriptCapture']
) {
  if (mode === 'off') return
  const info = await stat(transcriptPath)
  const pathKey = transcriptPathKey(transcriptPath)
  const previous = state.transcriptSnapshots[pathKey]
  // A checkpoint can stop before an unfinished JSONL line. In that case the
  // file's size and mtime are already recorded, but its tail still needs a
  // chance to become line-complete (or to flush at session end).
  if (transcriptCheckpointIsCurrent(previous, info.size, info.mtimeMs)) return

  const startOffset =
    previous && info.size >= previous.offset ? previous.offset : 0
  const chunkIndex = previous?.nextChunkIndex ?? 0
  // Persist the source path and last acknowledged offset before reading or
  // uploading so a later lifecycle hook can finish an incomplete tail.
  if (!previous) {
    state.transcriptSnapshots[pathKey] = {
      path: transcriptPath,
      byteSize: startOffset,
      mtimeMs: 0,
      contentSha256: null,
      capturedAt: event.timestamp,
      offset: startOffset,
      nextChunkIndex: chunkIndex,
    }
    await saveCaptureState(state)
  }
  const finalLine =
    event.event === 'session-end' || event.event === 'subagent-stop'
  const read = await readTranscriptChunk(
    transcriptPath,
    startOffset,
    TRANSCRIPT_MAX_BYTES,
    finalLine
  )
  if (read.byteSize === 0) return
  const inspected = inspectTranscript(read.bytes)

  if (mode === 'raw-restricted') {
    await uploadBytes(
      client,
      config,
      state,
      {
        kind: 'transcript',
        scope: captureScope(event, child),
        sourceAgentId: event.nativeAgentId,
        chunkIndex,
        format: inspected.format,
        mimeType: transcriptMimeType(inspected.format),
        byteSize: read.byteSize,
        contentSha256: null,
        incomplete: false,
        startedAt: inspected.startedAt,
        endedAt: inspected.endedAt ?? event.timestamp,
        messageCount: inspected.messageCount,
        sourceFormatVersion: inspected.sourceFormatVersion,
      },
      null
    )
    state.transcriptSnapshots[pathKey] = {
      path: transcriptPath,
      byteSize: info.size,
      mtimeMs: info.mtimeMs,
      contentSha256: null,
      capturedAt: event.timestamp,
      offset: read.nextOffset,
      nextChunkIndex: chunkIndex + 1,
    }
    await saveCaptureState(state)
    return
  }

  if (mode === 'metadata-only') {
    await uploadBytes(
      client,
      config,
      state,
      {
        kind: 'transcript',
        scope: captureScope(event, child),
        sourceAgentId: event.nativeAgentId,
        chunkIndex,
        format: inspected.format,
        mimeType: transcriptMimeType(inspected.format),
        byteSize: read.byteSize,
        contentSha256: null,
        incomplete: false,
        messageCount: inspected.messageCount,
        startedAt: inspected.startedAt,
        endedAt: inspected.endedAt ?? event.timestamp,
        sourceFormatVersion: inspected.sourceFormatVersion,
      },
      null
    )
    state.transcriptSnapshots[pathKey] = {
      path: transcriptPath,
      byteSize: info.size,
      mtimeMs: info.mtimeMs,
      contentSha256: null,
      capturedAt: event.timestamp,
      offset: read.nextOffset,
      nextChunkIndex: chunkIndex + 1,
    }
    await saveCaptureState(state)
  } else {
    const redacted = redactTranscript(read.bytes)
    const redactedInfo = inspectTranscript(redacted)
    const contentSha256 = createHash('sha256').update(redacted).digest('hex')
    const status = await uploadBytes(
      client,
      config,
      state,
      {
        kind: 'transcript',
        scope: captureScope(event, child),
        sourceAgentId: event.nativeAgentId,
        chunkIndex,
        format: redactedInfo.format,
        mimeType: transcriptMimeType(redactedInfo.format),
        byteSize: redacted.byteLength,
        contentSha256,
        incomplete: false,
        messageCount: redactedInfo.messageCount,
        startedAt: redactedInfo.startedAt,
        endedAt: redactedInfo.endedAt ?? event.timestamp,
        sourceFormatVersion: redactedInfo.sourceFormatVersion,
      },
      redacted
    )
    state.transcriptSnapshots[pathKey] = {
      path: transcriptPath,
      byteSize: info.size,
      mtimeMs: info.mtimeMs,
      contentSha256,
      capturedAt: event.timestamp,
      offset: read.nextOffset,
      nextChunkIndex: chunkIndex + 1,
    }
    if (status === 'captured' || status === 'incomplete')
      await saveCaptureState(state)
  }
}

function shouldCheckpoint(
  event: CaptureHookEvent,
  lastUploadedAt: number | null,
  sessionStartedAt: number
) {
  if (
    event.event === 'stop' ||
    event.event === 'pre-compact' ||
    event.event === 'session-end' ||
    event.event === 'subagent-stop'
  )
    return true
  return (
    event.timestamp - (lastUploadedAt ?? sessionStartedAt) >= CHECKPOINT_SECONDS
  )
}

async function appendTraceEvent(
  state: CaptureState,
  event: CaptureHookEvent,
  policy: CachedCapturePolicy
) {
  if (policy.traceCapture === 'off') return null
  if (policy.traceCapture === 'lifecycle' && event.event.startsWith('tool-'))
    return null
  const path = traceBundlePath(state)
  let currentSize = 0
  try {
    currentSize = (await stat(path)).size
  } catch (error) {
    if (!(
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'ENOENT'
    ))
      throw error
  }
  if (currentSize >= TRACE_MAX_BYTES) {
    state.trace.incomplete = true
    await saveCaptureState(state)
    return null
  }
  const traceEvent = toTraceEvent(event, {
    harnessSessionId: state.projectsHarnessSessionId,
    ...(state.runId ? { runId: state.runId } : {}),
    ...(state.executionId ? { executionId: state.executionId } : {}),
  })
  const line = redactTranscript(Buffer.from(serializeTraceEvent(traceEvent)))
  if (currentSize + line.byteLength > TRACE_MAX_BYTES) {
    state.trace.incomplete = true
    await saveCaptureState(state)
    return null
  }
  await appendFile(path, line, { mode: 0o600 })
  state.trace.eventCount += 1
  state.trace.startedAt ??= event.timestamp
  state.trace.endedAt = event.timestamp
  await saveCaptureState(state)
  return path
}

async function flushTrace(
  client: ProjectsOperatorClient,
  config: RuntimeConfig,
  state: CaptureState,
  event: CaptureHookEvent,
  child: boolean,
  policy: CachedCapturePolicy
) {
  if (policy.traceCapture === 'off') return
  const bundlePath = traceBundlePath(state)
  try {
    await stat(bundlePath)
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'ENOENT'
    )
      return
    throw error
  }
  if (!shouldCheckpoint(event, state.trace.uploadedAt, state.startedAt)) return

  const bounded = await readTranscriptChunk(
    bundlePath,
    state.trace.uploadedOffset ?? 0,
    TRACE_MAX_BYTES,
    true
  )
  // Trace lines were redacted before they were appended locally.
  const body = bounded.bytes
  if (body.byteLength === 0) return
  const partial = state.trace.incomplete
  const contentSha256 = createHash('sha256').update(body).digest('hex')
  const status = await uploadBytes(
    client,
    config,
    state,
    {
      kind: 'trace',
      scope: child ? 'subagent' : 'session',
      sourceAgentId: event.nativeAgentId,
      chunkIndex: state.trace.nextChunkIndex ?? 0,
      format: 'ndjson',
      mimeType: 'application/x-ndjson',
      byteSize: body.byteLength,
      contentSha256,
      incomplete: partial,
      eventCount: Buffer.from(body).toString('utf8').split('\n').filter(Boolean)
        .length,
      startedAt: state.trace.startedAt,
      endedAt: state.trace.endedAt ?? event.timestamp,
    },
    body
  )
  if (status === 'captured' || status === 'incomplete') {
    state.trace.uploadedSha256 = contentSha256
    state.trace.uploadedAt = event.timestamp
    state.trace.uploadedOffset = bounded.nextOffset
    state.trace.nextChunkIndex = (state.trace.nextChunkIndex ?? 0) + 1
    await saveCaptureState(state)
  }
}

async function completeSession(
  client: ProjectsOperatorClient,
  config: RuntimeConfig,
  state: CaptureState
) {
  const completed = await client.delivery.captureRuntime.completeSession(
    config.organizationId,
    state.projectsHarnessSessionId
  )
  if (completed.error !== null)
    throw new CaptureFailure('session-complete-failed')
  state.sessionEnded = true
  await saveCaptureState(state)
}

async function handleEvent(
  client: ProjectsOperatorClient,
  config: RuntimeConfig,
  event: CaptureHookEvent
) {
  const child =
    event.nativeAgentId !== undefined || event.event.startsWith('subagent-')
  const state = await ensureState(client, config, event, child)
  let captureError: unknown = null
  let policy: CachedCapturePolicy | null = null
  try {
    policy = await currentPolicy(client, config, state, event.timestamp)
  } catch (error) {
    captureError = error
  }

  if (policy && (child ? policy.captureSubagents : policy.captureMainAgent)) {
    await appendTraceEvent(state, event, policy).catch((error: unknown) => {
      captureError ??= error
    })
    const transcriptPath = child
      ? event.agentTranscriptPath
      : event.transcriptPath
    const lastTranscriptCapture = Object.values(
      state.transcriptSnapshots
    ).reduce<number | null>(
      (latest, snapshot) =>
        latest === null || snapshot.capturedAt > latest
          ? snapshot.capturedAt
          : latest,
      null
    )
    const transcriptCaptureEnabled =
      policy.transcriptCapture !== 'off' &&
      shouldCheckpoint(event, lastTranscriptCapture, state.startedAt)

    if (transcriptPath && transcriptCaptureEnabled)
      await captureTranscript(
        client,
        config,
        state,
        event,
        transcriptPath,
        child,
        policy.transcriptCapture
      ).catch((error: unknown) => {
        captureError ??= error
      })

    await flushTrace(client, config, state, event, child, policy).catch(
      (error: unknown) => {
        captureError ??= error
      }
    )
  }

  if (event.event === 'session-end' || event.event === 'subagent-stop')
    await completeSession(client, config, state).catch((error: unknown) => {
      captureError ??= error
    })

  if (captureError) throw captureError
}

function recoveryEvent(state: CaptureState): CaptureHookEvent {
  const transcriptPath = Object.values(state.transcriptSnapshots)
    .sort((left, right) => right.capturedAt - left.capturedAt)
    .find((snapshot) => snapshot.path)?.path
  const child = state.localAgentKey !== null
  return {
    harness: state.harness,
    event: child ? 'subagent-stop' : 'stop',
    nativeSessionId: state.nativeSessionId,
    ...(state.nativeAgentId ? { nativeAgentId: state.nativeAgentId } : {}),
    ...(transcriptPath
      ? child
        ? { agentTranscriptPath: transcriptPath }
        : { transcriptPath }
      : {}),
    timestamp: Math.floor(Date.now() / 1000),
    metadata: { recovery: true },
  }
}

function scheduleRecovery() {
  const entrypoint = process.argv[1]
  if (!entrypoint) return
  const worker = spawn(process.execPath, [entrypoint, 'recover'], {
    detached: true,
    env: process.env,
    stdio: 'ignore',
  })
  worker.on('error', () => undefined)
  worker.unref()
}

async function runRecovery(command: 'flush' | 'recover') {
  const config = loadCaptureConfig()
  const client = createCaptureProjectsOperatorClient(config)
  const states = (await listCaptureStates()).filter(
    (state) => state.organizationId === config.organizationId
  )
  let failed = 0
  for (const state of states) {
    if (state.sessionEnded && command === 'flush') continue
    try {
      await handleEvent(client, config, recoveryEvent(state))
    } catch {
      failed += 1
    }
  }
  process.stdout.write(
    JSON.stringify({ ok: failed === 0, recovered: states.length, failed })
  )
}

async function runCaptureHook() {
  const harness = process.argv[3]
  let eventName: string | undefined = process.argv[4]
  const writeSafeResponse = (ok: boolean) => {
    if (harness === 'claude-code') return
    if (harness === 'codex' || harness === 'codex-cli') {
      if (eventName === 'Stop' || eventName === 'SubagentStop')
        process.stdout.write(JSON.stringify({ continue: true }))
      return
    }
    if (harness === 'cursor') process.stdout.write(JSON.stringify({ ok }))
  }

  try {
    const command = process.argv[2]
    if (command === 'flush' || command === 'recover') {
      await runRecovery(command)
      return
    }
    if (command !== 'hook') throw new CaptureFailure('capture-command-invalid')

    const payload = await readStdinJson()
    if (!harness) throw new CaptureFailure('harness-required')
    eventName ??= safeId(
      typeof payload.hook_event_name === 'string'
        ? payload.hook_event_name
        : typeof payload.event === 'string'
          ? payload.event
          : undefined
    )
    const eventOverride = eventName
    const event = normalize(harness, payload, eventOverride)
    if (event) {
      if (event.event === 'session-start') scheduleRecovery()
      const config = loadCaptureConfig()
      const client = createCaptureProjectsOperatorClient(config)
      await handleEvent(client, config, event)
    }
    writeSafeResponse(true)
  } catch (error) {
    const code =
      error instanceof ConfigError
        ? error.variable === 'PROJECTS_CAPTURE_TOKEN'
          ? 'capture-credential-missing'
          : 'capture-config-invalid'
        : safeErrorCode(error)
    process.stderr.write(`[876 capture] ${code}\n`)
    writeSafeResponse(false)
    process.exitCode = 0
  }
}

await runCaptureHook()

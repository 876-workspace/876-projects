import { gunzipSync } from 'node:zlib'
import {
  agentArtifactReadUrlSchema,
  agentTraceEventSummarySchema,
  agentTraceEventsResponseSchema,
  agentTranscriptSearchResponseSchema,
} from '@876/projects/contracts'
import { create876StorageServiceClient } from '@876/storage/service'

import { getError } from '../../http/errors.js'
import { serviceCredential } from '../../platform/service-credential.js'
import { emitDeliveryEvent } from '../delivery/delivery.event-write.js'
import { resolveEnabledTenant } from '../delivery/delivery.service.js'
import * as repository from './agent-capture.repository.js'

const SOURCE_APP_ID = '876-projects'
const TRANSCRIPT_MAX_BYTES = 50 * 1024 * 1024
const TRACE_MAX_BYTES = 25 * 1024 * 1024
const SEARCH_MAX_RESULTS = 20
const TRACE_MAX_EVENTS = 100

type ArtifactKind = 'transcript' | 'trace'

function storage() {
  return create876StorageServiceClient({
    baseUrl: process.env.STORAGE_API_URL,
    credential: serviceCredential(),
  })
}

function archiveUnavailable() {
  return getError('projects/invalid-request', {
    description: 'This artifact is unavailable for human inspection.',
  })
}

function failure(error: ReturnType<typeof archiveUnavailable>) {
  return { data: null, error } as const
}

async function readableArtifact(
  organizationId: string,
  input: {
    runId: string
    artifactId: string
    kind: ArtifactKind
    actorUserId: string
    action?: 'view' | 'download' | 'search' | 'trace-view'
  }
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return failure(tenant.error)
  const run = await repository.findRun(tenant.data.id, input.runId)
  if (!run) return failure(getError('projects/run-not-found'))

  const artifact =
    input.kind === 'transcript'
      ? await repository.findTranscriptInRun(
          tenant.data.id,
          input.runId,
          input.artifactId
        )
      : await repository.findTraceInRun(
          tenant.data.id,
          input.runId,
          input.artifactId
        )

  if (
    !artifact?.fileId ||
    !['captured', 'incomplete'].includes(artifact.captureStatus) ||
    artifact.redactionStatus !== 'redacted'
  )
    return failure(archiveUnavailable())

  const readUrl = await storage().files.createReadUrl(
    artifact.fileId,
    { sourceAppId: SOURCE_APP_ID, actorUserId: input.actorUserId },
    { expires_in: 60 }
  )
  if (readUrl.error !== null) {
    console.error('projects.agent_capture.storage_read_url_failed')
    return failure(archiveUnavailable())
  }

  await emitDeliveryEvent(tenant.data.id, {
    projectId: run.projectId,
    issueId: run.issueId,
    runId: run.id,
    subjectType: 'run',
    subjectId: run.id,
    eventType: 'archive.accessed',
    actorType: 'user',
    actorUserId: input.actorUserId,
    metadata: {
      action: input.action ?? 'view',
      kind: input.kind,
      artifactId: input.artifactId,
    },
  })

  return {
    data: {
      artifact,
      url: readUrl.data.url,
      expiresAt: readUrl.data.expires_at,
      tenantId: tenant.data.id,
      run,
    },
    error: null,
  } as const
}

export async function createHumanArtifactReadUrl(
  organizationId: string,
  input: {
    runId: string
    artifactId: string
    kind: ArtifactKind
    actorUserId: string
    action?: 'view' | 'download'
  }
) {
  const result = await readableArtifact(organizationId, input)
  if (result.error !== null) return failure(result.error)

  return {
    data: agentArtifactReadUrlSchema.parse({
      object: 'projects.agent-artifact-read-url',
      url: result.data.url,
      expiresAt: result.data.expiresAt,
    }),
    error: null,
  } as const
}

async function readBoundedBytes(url: string, maxBytes: number) {
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      redirect: 'error',
    })
    if (!response.ok || !response.body) return null
    const declaredSize = Number(response.headers.get('content-length'))
    if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
      await response.body.cancel()
      return null
    }

    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let byteSize = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      byteSize += value.byteLength
      if (byteSize > maxBytes) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
    return Buffer.concat(chunks, byteSize)
  } catch {
    return null
  }
}

function decodeArtifact(input: Buffer, encoding: string, maxBytes: number) {
  if (encoding === 'identity') return input
  if (encoding !== 'gzip') return null
  try {
    return gunzipSync(input, { maxOutputLength: maxBytes })
  } catch {
    return null
  }
}

async function readArtifactText(
  organizationId: string,
  input: {
    runId: string
    artifactId: string
    kind: ArtifactKind
    actorUserId: string
    action?: 'view' | 'download' | 'search' | 'trace-view'
  }
) {
  const readable = await readableArtifact(organizationId, input)
  if (readable.error !== null) return failure(readable.error)
  const maxBytes =
    input.kind === 'transcript' ? TRANSCRIPT_MAX_BYTES : TRACE_MAX_BYTES
  const bytes = await readBoundedBytes(readable.data.url, maxBytes)
  if (!bytes) return failure(archiveUnavailable())
  const decoded = decodeArtifact(
    bytes,
    readable.data.artifact.encoding,
    maxBytes * 2
  )
  if (!decoded) return failure(archiveUnavailable())
  return {
    data: {
      artifact: readable.data.artifact,
      text: decoded.toString('utf8'),
    },
    error: null,
  } as const
}

function parseMessageLine(line: string) {
  try {
    const value: unknown = JSON.parse(line)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    const record = value as Record<string, unknown>
    const speaker = [record.role, record.speaker, record.type].find(
      (entry): entry is string => typeof entry === 'string'
    )
    const timestamp = [
      record.timestamp,
      record.at,
      record.createdAt,
      record.created_at,
    ].find(
      (entry): entry is number | string =>
        typeof entry === 'number' || typeof entry === 'string'
    )
    if (timestamp === undefined) return { speaker: speaker ?? null }
    const parsed =
      typeof timestamp === 'number'
        ? timestamp > 1_000_000_000_000
          ? Math.floor(timestamp / 1000)
          : timestamp
        : Math.floor(Date.parse(timestamp) / 1000)
    return {
      speaker: speaker ?? null,
      timestamp: Number.isFinite(parsed) ? parsed : null,
    }
  } catch {
    return {}
  }
}

function excerptAround(line: string, query: string) {
  const lowerLine = line.toLocaleLowerCase()
  const startMatch = lowerLine.indexOf(query.toLocaleLowerCase())
  const start = Math.max(0, startMatch - 96)
  const end = Math.min(line.length, startMatch + query.length + 120)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < line.length ? '…' : ''
  return `${prefix}${line.slice(start, end)}${suffix}`.slice(0, 300)
}

export async function searchTranscript(
  organizationId: string,
  input: {
    runId: string
    transcriptId: string
    actorUserId: string
    query: string
    limit: number
  }
) {
  const query = input.query.trim()
  if (!query || query.length > 200)
    return failure(
      getError('projects/invalid-request', {
        description: 'Enter a search term between 1 and 200 characters.',
      })
    )
  const artifact = await readArtifactText(organizationId, {
    runId: input.runId,
    artifactId: input.transcriptId,
    kind: 'transcript',
    actorUserId: input.actorUserId,
    action: 'search',
  })
  if (artifact.error !== null) return failure(artifact.error)

  const results: Array<{
    messageIndex: number
    timestamp: number | null
    speaker: string | null
    excerpt: string
  }> = []
  const lines = artifact.data.text.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (!line || !line.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
      continue
    const parsed = parseMessageLine(line)
    results.push({
      messageIndex: index + 1,
      timestamp: parsed.timestamp ?? null,
      speaker: parsed.speaker ?? null,
      excerpt: excerptAround(line, query),
    })
    if (results.length >= Math.min(input.limit, SEARCH_MAX_RESULTS)) break
  }

  return {
    data: agentTranscriptSearchResponseSchema.parse({
      object: 'projects.agent-transcript-search',
      transcriptId: input.transcriptId,
      query,
      results,
    }),
    error: null,
  } as const
}

export async function listTraceEvents(
  organizationId: string,
  input: {
    runId: string
    traceId: string
    actorUserId: string
    event?: string
    tool?: string
    agentId?: string
    failedOnly: boolean
    from?: number
    to?: number
    limit: number
  }
) {
  const artifact = await readArtifactText(organizationId, {
    runId: input.runId,
    artifactId: input.traceId,
    kind: 'trace',
    actorUserId: input.actorUserId,
    action: 'trace-view',
  })
  if (artifact.error !== null) return failure(artifact.error)

  const events = []
  for (const line of artifact.data.text.split(/\r?\n/)) {
    if (!line) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      continue
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
    const record = parsed as Record<string, unknown>
    const event = agentTraceEventSummarySchema.safeParse({
      at: record.at,
      harness: record.harness,
      nativeAgentId: record.nativeAgentId ?? null,
      event: record.event,
      tool: record.tool,
    })
    if (!event.success) continue
    const value = event.data
    if (input.event && value.event !== input.event) continue
    if (
      input.tool &&
      !value.tool?.name
        .toLocaleLowerCase()
        .includes(input.tool.toLocaleLowerCase())
    )
      continue
    if (input.agentId && value.nativeAgentId !== input.agentId) continue
    if (
      input.failedOnly &&
      value.event !== 'tool.failure' &&
      value.tool?.success !== false
    )
      continue
    if (input.from !== undefined && value.at < input.from) continue
    if (input.to !== undefined && value.at > input.to) continue
    events.push(value)
    if (events.length >= Math.min(input.limit, TRACE_MAX_EVENTS)) break
  }

  return {
    data: agentTraceEventsResponseSchema.parse({
      object: 'projects.agent-trace-events',
      traceId: input.traceId,
      events,
    }),
    error: null,
  } as const
}

import {
  CLAUDE_HARNESS_KEY,
  CLAUDE_SERVICE_NAMES,
  isSupportedClaudeVersion,
  mapClaudeScope,
} from '@876/projects/runtime/claude-otlp'
import {
  CODEX_HARNESS_KEY,
  CODEX_SERVICE_NAMES,
  isSupportedCodexVersion,
  mapCodexScope,
} from '@876/projects/runtime/codex-otlp'
import {
  firstStringAttribute,
  type OtlpScopeRecords,
} from '@876/projects/runtime/otlp-records'
import {
  mergeMapperResults,
  resolveHarnessIdentity,
  scopeServiceIdentity,
  type OtlpMapperContext,
  type OtlpMapperWarning,
} from '@876/projects/runtime/otlp-shared'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { resolveEnabledTenant } from '../delivery/index.js'
import {
  ingestRuntimeEvents,
  type IngestedEventResult,
} from './runtime.ingest.service.js'
import {
  validateObserverCredential,
  recordObserverHeartbeat,
} from './runtime.observer.service.js'
import {
  decodeOtlpLogs,
  decodeOtlpTraces,
  discriminateOtlp,
  OtlpDecodeError,
  type OtlpSignal,
} from './runtime.otlp.protobuf.js'
import * as repository from './runtime.repository.js'
import {
  observerCoverageInputs,
  refreshProjectionCoverage,
} from './runtime.projection.service.js'

export const OTLP_MAX_BYTES = 4 * 1024 * 1024
export const OTLP_PROTOBUF_CONTENT_TYPE = 'application/x-protobuf'
const DIAGNOSTIC_CAP = 25

const KNOWN_SERVICE_NAMES: Record<string, string> = {
  ...CLAUDE_SERVICE_NAMES,
  ...CODEX_SERVICE_NAMES,
}

const SESSION_ID_KEYS = [
  'session.id',
  'thread.id',
  'conversation.id',
  'ccr.session.id',
]

export type OtlpReceiveInput = {
  contentType: string | null
  body: Uint8Array
  signal: OtlpSignal | null
  harnessKey: string | null
  harnessVersion: string | null
}

export type OtlpDiagnostics = {
  signal: OtlpSignal
  harnessKey: string
  harnessVersion: string | null
  accepted: number
  duplicates: number
  warnings: OtlpMapperWarning[]
  unrecognizedClasses: string[]
}

function scopeSessionId(scope: OtlpScopeRecords): string | null {
  const fromResource = firstStringAttribute(
    scope.resource.attributes,
    SESSION_ID_KEYS
  )
  if (fromResource !== null) return fromResource
  for (const span of scope.spans) {
    const fromSpan = firstStringAttribute(span.attributes, SESSION_ID_KEYS)
    if (fromSpan !== null) return fromSpan
  }
  for (const log of scope.logs) {
    const fromLog = firstStringAttribute(log.attributes, SESSION_ID_KEYS)
    if (fromLog !== null) return fromLog
  }
  return null
}

/**
 * Authenticated OTLP ingestion. One signal per request, one native
 * session per batch, one verified mapper per harness version.
 * Anything unrecognized is counted and reported, never ingested.
 */
export async function receiveOtlp(
  organizationId: string,
  rawToken: string,
  input: OtlpReceiveInput
): Promise<ServiceResult<OtlpDiagnostics>> {
  if (
    input.contentType === null ||
    !input.contentType.startsWith(OTLP_PROTOBUF_CONTENT_TYPE)
  )
    return {
      data: null,
      error: getError('projects/runtime-otlp-unsupported-media'),
    }
  if (input.body.length === 0 || input.body.length > OTLP_MAX_BYTES)
    return {
      data: null,
      error:
        input.body.length === 0
          ? getError('projects/runtime-otlp-empty')
          : getError('projects/runtime-payload-too-large'),
    }

  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id

  const credential = await validateObserverCredential(organizationId, rawToken)
  if (credential.error !== null) return { data: null, error: credential.error }
  if (credential.data.tenantId !== tenantId)
    return {
      data: null,
      error: getError('projects/runtime-cross-session-denied'),
    }

  let decoded: { signal: OtlpSignal; scopes: OtlpScopeRecords[] }
  try {
    if (input.signal === 'traces')
      decoded = {
        signal: 'traces',
        scopes: decodeOtlpTraces(input.body).scopes,
      }
    else if (input.signal === 'logs')
      decoded = { signal: 'logs', scopes: decodeOtlpLogs(input.body).scopes }
    else {
      const discriminated = discriminateOtlp(input.body)
      if ('error' in discriminated)
        return {
          data: null,
          error: getError(
            discriminated.error === 'empty'
              ? 'projects/runtime-otlp-empty'
              : 'projects/runtime-otlp-ambiguous'
          ),
        }
      decoded = {
        signal: discriminated.signal,
        scopes: discriminated.decoded.scopes,
      }
    }
  } catch (error) {
    if (error instanceof OtlpDecodeError) {
      await repository.recordMalformedEvent(
        tenantId,
        credential.data.observerInstanceId
      )
      await recordObserverHeartbeat(
        organizationId,
        credential.data.observerInstanceId,
        {},
        {
          hasMcpActivity: false,
          hasProcessActivity: false,
        }
      )
      return {
        data: null,
        error: error.message.includes('exceeds')
          ? getError('projects/runtime-payload-too-large')
          : getError('projects/runtime-otlp-empty'),
      }
    }
    throw error
  }

  const sessions = new Set(
    decoded.scopes
      .map(scopeSessionId)
      .filter((session): session is string => session !== null)
  )
  if (sessions.size !== 1)
    return {
      data: null,
      error: getError('projects/runtime-session-missing'),
    }
  const externalSessionId = [...sessions][0] as string

  // Check every scope before aggregation. Collapsing mixed resource names to
  // null would let a header hide a contradictory harness in the same batch.
  const scopeHarnesses = decoded.scopes.map((scope) => {
    const service = scopeServiceIdentity(scope)
    return resolveHarnessIdentity(
      service.serviceName,
      service.serviceVersion,
      { harnessKey: input.harnessKey, harnessVersion: input.harnessVersion },
      KNOWN_SERVICE_NAMES
    )
  })
  if (
    scopeHarnesses.some(
      (identity) =>
        'error' in identity && identity.error === 'harness-identity-mismatch'
    ) ||
    new Set(
      scopeHarnesses.flatMap((identity) =>
        'harnessKey' in identity ? [identity.harnessKey] : []
      )
    ).size > 1
  )
    return {
      data: null,
      error: getError('projects/runtime-cross-session-denied'),
    }

  const serviceNames = new Set(
    decoded.scopes.map((scope) => scopeServiceIdentity(scope).serviceName ?? '')
  )
  const serviceVersions = new Set(
    decoded.scopes
      .map((scope) => scopeServiceIdentity(scope).serviceVersion)
      .filter((version): version is string => version !== null)
  )
  const identity = resolveHarnessIdentity(
    serviceNames.size === 1 ? ([...serviceNames][0] as string) || null : null,
    serviceVersions.size === 1 ? ([...serviceVersions][0] as string) : null,
    { harnessKey: input.harnessKey, harnessVersion: input.harnessVersion },
    KNOWN_SERVICE_NAMES
  )
  if ('error' in identity)
    return {
      data: null,
      error: getError(
        identity.error === 'harness-identity-mismatch'
          ? 'projects/runtime-cross-session-denied'
          : 'projects/runtime-harness-unknown'
      ),
    }

  const supported =
    identity.harnessKey === CLAUDE_HARNESS_KEY
      ? isSupportedClaudeVersion(identity.harnessVersion)
      : identity.harnessKey === CODEX_HARNESS_KEY
        ? isSupportedCodexVersion(identity.harnessVersion)
        : false
  if (!supported)
    return {
      data: null,
      error: getError('projects/runtime-harness-version-unsupported'),
    }

  const observer = await repository.retrieveObserver(
    tenantId,
    credential.data.observerInstanceId
  )
  if (!observer)
    return {
      data: null,
      error: getError('projects/runtime-observer-not-found'),
    }
  if (
    observer.externalSessionId !== externalSessionId ||
    observer.harnessKey !== identity.harnessKey
  )
    return {
      data: null,
      error: getError('projects/runtime-cross-session-denied'),
    }

  const mapperContext: OtlpMapperContext = {
    organizationId,
    credentialId: credential.data.credentialId,
    externalSessionId,
    projectId: observer.projectId,
    harnessKey: identity.harnessKey,
    harnessVersion: identity.harnessVersion,
    harnessIdentitySource: input.harnessKey ? 'exporter-header' : 'resource',
  }
  const mapped = mergeMapperResults(
    decoded.scopes.map((scope) =>
      identity.harnessKey === CLAUDE_HARNESS_KEY
        ? mapClaudeScope(mapperContext, scope)
        : mapCodexScope(mapperContext, scope)
    )
  )

  const ingested: IngestedEventResult[] = []
  for (let offset = 0; offset < mapped.events.length; offset += 200) {
    const batch = await ingestRuntimeEvents(organizationId, rawToken, {
      events: mapped.events.slice(offset, offset + 200),
    })
    if (batch.error !== null) return { data: null, error: batch.error }
    ingested.push(...batch.data)
  }
  const accepted = ingested.filter((result) => !result.duplicate).length
  const duplicates = ingested.length - accepted

  // Coverage telemetry: observed classes refresh every bound
  // execution touched by this batch.
  const coverage = observerCoverageInputs(observer)
  const observedClasses = [
    ...new Set([
      ...coverage.observedClasses,
      ...ingested.map((result) => result.event.kind),
    ]),
  ]
  const boundExecutions = [
    ...new Set(
      ingested
        .map((result) => result.event.executionId)
        .filter((id): id is string => id !== null)
    ),
  ]
  for (const executionId of boundExecutions)
    await refreshProjectionCoverage(
      tenantId,
      executionId,
      coverage.expectedClasses,
      observedClasses
    )

  return {
    data: {
      signal: decoded.signal,
      harnessKey: identity.harnessKey,
      harnessVersion: identity.harnessVersion,
      accepted,
      duplicates,
      warnings: mapped.warnings.slice(0, DIAGNOSTIC_CAP),
      unrecognizedClasses: [...new Set(mapped.unrecognizedClasses)].slice(
        0,
        DIAGNOSTIC_CAP
      ),
    },
    error: null,
  }
}

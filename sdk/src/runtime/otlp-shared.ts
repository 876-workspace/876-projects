import { createHash } from 'node:crypto'
import type { UsageObservationInput } from '../types.js'
import type { RuntimeEventIngest } from './envelope.js'
import {
  firstStringAttribute,
  nanoToSeconds,
  numericAttribute,
  OTLP_STATUS_ERROR,
  stringAttribute,
  type OtlpAttributes,
  type OtlpScopeRecords,
  type OtlpSpan,
} from './otlp-records.js'

/**
 * Shared OTLP mapper context. The harness identity comes from explicit
 * 876 headers when the launcher configures the exporter, else from
 * resource attributes; a mismatch rejects the batch before mapping.
 */
export type OtlpMapperContext = {
  organizationId: string
  credentialId: string
  externalSessionId: string
  projectId: string | null
  harnessKey: string
  harnessVersion: string | null
  harnessIdentitySource?: 'exporter-header' | 'resource'
}

export type OtlpMapperWarning = {
  code: string
  detail: string
}

export type OtlpMapperResult = {
  events: RuntimeEventIngest[]
  /** Provider requests, for the usage ledger. They make no events. */
  usage: UsageObservationInput[]
  warnings: OtlpMapperWarning[]
  recognizedClasses: string[]
  unrecognizedClasses: string[]
  malformed: number
}

export function emptyMapperResult(): OtlpMapperResult {
  return {
    events: [],
    usage: [],
    warnings: [],
    recognizedClasses: [],
    unrecognizedClasses: [],
    malformed: 0,
  }
}

function mergeResult(
  target: OtlpMapperResult,
  source: OtlpMapperResult
): OtlpMapperResult {
  target.events.push(...source.events)
  target.usage.push(...source.usage)
  target.warnings.push(...source.warnings)
  target.recognizedClasses.push(...source.recognizedClasses)
  target.unrecognizedClasses.push(...source.unrecognizedClasses)
  target.malformed += source.malformed
  return target
}

export function mergeMapperResults(
  results: OtlpMapperResult[]
): OtlpMapperResult {
  return results.reduce(mergeResult, emptyMapperResult())
}

export function spanSourceId(span: OtlpSpan, phase: 'start' | 'end'): string {
  return `otlp:span:${span.traceId}:${span.spanId}:${phase}`
}

export function logSourceId(
  timeUnixNano: bigint,
  eventName: string | null,
  attributes: OtlpAttributes
): string {
  const canonical = JSON.stringify({
    t: timeUnixNano.toString(),
    n: eventName,
    a: attributes,
  })
  return `otlp:log:${createHash('sha256').update(canonical).digest('hex').slice(0, 32)}`
}

export type SpanOutcome = { ok: true } | { ok: false; quota: boolean }

/**
 * Classify a span outcome from status codes and error-type attributes
 * only. Messages are read transiently for quota classification and
 * never stored; nothing from this function carries content.
 */
export function classifySpanOutcome(span: OtlpSpan): SpanOutcome {
  if (span.status.code !== OTLP_STATUS_ERROR) return { ok: true }
  const httpStatus = numericAttribute(span.attributes, 'http.status_code')
  if (httpStatus === 429) return { ok: false, quota: true }
  const errorType = firstStringAttribute(span.attributes, [
    'error.type',
    'exception.type',
    'gen_ai.response.finish_reasons',
  ])
  if (
    errorType !== null &&
    /rate.?limit|quota|usage.?exhaust|429/i.test(errorType)
  )
    return { ok: false, quota: true }
  if (
    span.status.message !== null &&
    /rate limit|quota|usage exhausted|429|too many requests/i.test(
      span.status.message
    )
  )
    return { ok: false, quota: true }
  return { ok: false, quota: false }
}

function baseIngest(
  context: OtlpMapperContext,
  sourceEventId: string,
  occurredAt: number,
  sourceEventName: string | null
): Omit<RuntimeEventIngest, 'kind' | 'safeAttributes'> {
  return {
    sourceEventId,
    credentialId: context.credentialId,
    occurredAt,
    organizationId: context.organizationId,
    projectId: context.projectId,
    externalSessionId: context.externalSessionId,
    harnessKey: context.harnessKey,
    harnessVersion: context.harnessVersion,
    source: 'otlp',
    sourceEventName,
  }
}

/**
 * Expand one span into start/end boundary events. Long spans bracket
 * work even when the harness emits nothing in between; the end phase
 * carries the outcome classification.
 */
export function spanBoundaries(
  context: OtlpMapperContext,
  span: OtlpSpan,
  kinds: {
    start: RuntimeEventIngest['kind']
    complete: RuntimeEventIngest['kind']
    failed: RuntimeEventIngest['kind']
  },
  buildAttributes: (span: OtlpSpan) => Record<string, unknown>,
  turnId: string | null = null
): RuntimeEventIngest[] {
  const attributes = buildAttributes(span)
  if (context.harnessIdentitySource)
    attributes.harnessIdentitySource = context.harnessIdentitySource
  const start: RuntimeEventIngest = {
    ...baseIngest(
      context,
      spanSourceId(span, 'start'),
      nanoToSeconds(span.startTimeUnixNano),
      span.name
    ),
    kind: kinds.start,
    turnId,
    parentEventId: null,
    nativeItemId: span.spanId,
    safeAttributes: attributes,
  }
  const outcome = classifySpanOutcome(span)
  const end: RuntimeEventIngest = {
    ...baseIngest(
      context,
      spanSourceId(span, 'end'),
      nanoToSeconds(span.endTimeUnixNano),
      span.name
    ),
    kind: outcome.ok ? kinds.complete : kinds.failed,
    turnId,
    parentEventId: start.sourceEventId,
    nativeItemId: span.spanId,
    safeAttributes: attributes,
  }
  return [start, end]
}

/** Metadata-only scalar extraction with length caps; drops the rest. */
/**
 * Terminal quota event derived from an error span. Quota stays visible
 * even when the harness dies right after; the Run itself stays
 * nonterminal.
 */
export function quotaExhaustedEvent(
  context: OtlpMapperContext,
  span: { spanId: string; endTimeUnixNano: bigint; name: string },
  traceId: string
): RuntimeEventIngest {
  return {
    sourceEventId: `otlp:span:${traceId}:${span.spanId}:end:quota`,
    credentialId: context.credentialId,
    occurredAt: nanoToSeconds(span.endTimeUnixNano),
    organizationId: context.organizationId,
    projectId: context.projectId,
    externalSessionId: context.externalSessionId,
    harnessKey: context.harnessKey,
    harnessVersion: context.harnessVersion,
    source: 'otlp',
    kind: 'quota.exhausted',
    sourceEventName: span.name,
    turnId: null,
    parentEventId: null,
    nativeItemId: span.spanId,
    safeAttributes: {},
  }
}

export function cappedString(
  value: string | null,
  maxLength = 200
): string | null {
  if (value === null) return null
  return value.length > maxLength ? value.slice(0, maxLength) : value
}

export function toolNameFrom(
  attributes: OtlpAttributes,
  keys: string[]
): string | null {
  return cappedString(firstStringAttribute(attributes, keys))
}

export function modelNameFrom(attributes: OtlpAttributes): string | null {
  return cappedString(
    firstStringAttribute(attributes, [
      'gen_ai.response.model',
      'gen_ai.request.model',
      'model',
    ])
  )
}

// Keep request and response evidence independently: an alias in a request
// does not prove which model served it. Provider is the serving namespace,
// never inferred from either model string.
export function modelIdentityFrom(
  attributes: OtlpAttributes
): Record<string, string> {
  const identity: Record<string, string> = {}
  const model = modelNameFrom(attributes)
  if (model !== null) identity.model = model
  for (const [target, source] of [
    ['requestedModel', 'gen_ai.request.model'],
    ['responseModel', 'gen_ai.response.model'],
    ['provider', 'gen_ai.provider.name'],
  ]) {
    const value = cappedString(firstStringAttribute(attributes, [source]))
    if (value !== null) identity[target] = value
  }
  return identity
}

export function tokenCountsFrom(
  attributes: OtlpAttributes
): Record<string, number> {
  const counts: Record<string, number> = {}
  const input = numericAttribute(attributes, 'gen_ai.usage.input_tokens')
  const output = numericAttribute(attributes, 'gen_ai.usage.output_tokens')
  if (input !== null) counts.tokensIn = Math.max(0, Math.floor(input))
  if (output !== null) counts.tokensOut = Math.max(0, Math.floor(output))
  return counts
}

/**
 * Resolve the harness identity for a scope. Explicit 876 headers win
 * when present; otherwise the resource service name maps through
 * the known table. Unknown names fail closed with a diagnostic.
 */
export function resolveHarnessIdentity(
  serviceName: string | null,
  serviceVersion: string | null,
  headers: { harnessKey: string | null; harnessVersion: string | null },
  knownServiceNames: Record<string, string>
): { harnessKey: string; harnessVersion: string | null } | { error: string } {
  if (headers.harnessKey !== null) {
    if (
      serviceName !== null &&
      knownServiceNames[serviceName] !== undefined &&
      knownServiceNames[serviceName] !== headers.harnessKey
    )
      return { error: 'harness-identity-mismatch' }
    return {
      harnessKey: headers.harnessKey,
      harnessVersion: headers.harnessVersion ?? serviceVersion,
    }
  }
  if (serviceName !== null && knownServiceNames[serviceName] !== undefined)
    return {
      harnessKey: knownServiceNames[serviceName] as string,
      harnessVersion: serviceVersion,
    }
  return { error: 'unknown-harness' }
}

export function scopeServiceIdentity(scope: OtlpScopeRecords): {
  serviceName: string | null
  serviceVersion: string | null
} {
  return {
    serviceName: stringAttribute(scope.resource.attributes, 'service.name'),
    serviceVersion: stringAttribute(
      scope.resource.attributes,
      'service.version'
    ),
  }
}

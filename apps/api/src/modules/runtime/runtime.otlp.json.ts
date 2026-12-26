import type {
  OtlpAttributes,
  OtlpAttributeValue,
  OtlpScopeRecords,
} from '@876/projects/runtime/otlp-records'
import {
  OTLP_MAX_RECORDS,
  OtlpDecodeError,
  type DecodedOtlp,
} from './runtime.otlp.protobuf.js'

type Json = Record<string, unknown>

const object = (value: unknown): Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Json)
    : {}
const list = (value: unknown): Json[] =>
  Array.isArray(value) ? value.map(object) : []
const text = (value: unknown) => (typeof value === 'string' ? value : null)

/** Only plain values: a list or a map is nothing that a mapper reads. */
function plainValue(raw: unknown): OtlpAttributeValue | null {
  const { stringValue, boolValue, intValue, doubleValue } = object(raw)
  if (typeof stringValue === 'string') return stringValue
  if (typeof boolValue === 'boolean') return boolValue
  // A 64-bit integer is a text in JSON.
  if (typeof intValue === 'string' || typeof intValue === 'number') {
    const number = Number(intValue)
    return Number.isSafeInteger(number) ? number : String(intValue)
  }
  return typeof doubleValue === 'number' ? doubleValue : null
}

function attributesOf(raw: unknown): OtlpAttributes {
  const attributes: OtlpAttributes = {}
  for (const { key, value } of list(raw)) {
    const plain = plainValue(value)
    if (typeof key === 'string' && plain !== null) attributes[key] = plain
  }
  return attributes
}

function nanoOf(raw: unknown): bigint {
  const digits = String(raw ?? '')
  return /^\d{1,20}$/.test(digits) ? BigInt(digits) : 0n
}

/**
 * Decodes the JSON form of an ExportLogsServiceRequest. As in the binary form,
 * the body of a record is never read, because it is content.
 */
export function decodeOtlpLogsJson(bytes: Uint8Array): DecodedOtlp {
  let request: Json
  try {
    request = object(JSON.parse(Buffer.from(bytes).toString('utf8')))
  } catch {
    throw new OtlpDecodeError('payload is not JSON')
  }
  const scopes: OtlpScopeRecords[] = []
  let records = 0
  for (const resourceLogs of list(request.resourceLogs)) {
    const resource = {
      attributes: attributesOf(object(resourceLogs.resource).attributes),
    }
    for (const scopeLogs of list(resourceLogs.scopeLogs)) {
      const logRecords = list(scopeLogs.logRecords)
      records += logRecords.length
      if (records > OTLP_MAX_RECORDS)
        throw new OtlpDecodeError(
          `payload exceeds ${OTLP_MAX_RECORDS} records; split the batch`
        )
      const scope = object(scopeLogs.scope)
      scopes.push({
        scopeName: text(scope.name),
        scopeVersion: text(scope.version),
        resource,
        spans: [],
        logs: logRecords.map((record) => ({
          timeUnixNano: nanoOf(record.timeUnixNano),
          observedTimeUnixNano: nanoOf(record.observedTimeUnixNano) || null,
          severityNumber: null,
          severityText: null,
          eventName: text(record.eventName),
          traceId: null,
          spanId: null,
          attributes: attributesOf(record.attributes),
        })),
      })
    }
  }
  return { scopes }
}

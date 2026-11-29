/**
 * Decoded OTLP record shapes shared by the API protobuf receiver and
 * the harness mappers. Only supported fields are represented: the
 * decoder drops everything else before mapping, and mappers never see
 * raw bodies, prompts, or reasoning.
 */

export type OtlpAttributeValue =
  | string
  | number
  | boolean
  | Uint8Array
  | OtlpAttributeValue[]
  | { [key: string]: OtlpAttributeValue }

export type OtlpAttributes = Record<string, OtlpAttributeValue>

export type OtlpResource = {
  attributes: OtlpAttributes
}

export type OtlpSpanStatus = {
  code: number
  message: string | null
}

export type OtlpSpan = {
  traceId: string
  spanId: string
  parentSpanId: string | null
  name: string
  startTimeUnixNano: bigint
  endTimeUnixNano: bigint
  attributes: OtlpAttributes
  status: OtlpSpanStatus
}

export type OtlpLogRecord = {
  timeUnixNano: bigint
  observedTimeUnixNano: bigint | null
  severityNumber: number | null
  severityText: string | null
  eventName: string | null
  traceId: string | null
  spanId: string | null
  attributes: OtlpAttributes
}

export type OtlpScopeRecords = {
  scopeName: string | null
  scopeVersion: string | null
  resource: OtlpResource
  spans: OtlpSpan[]
  logs: OtlpLogRecord[]
}

export const OTLP_STATUS_UNSET = 0
export const OTLP_STATUS_OK = 1
export const OTLP_STATUS_ERROR = 2

export function nanoToSeconds(nano: bigint): number {
  return Number(nano / 1_000_000_000n)
}

export function stringAttribute(
  attributes: OtlpAttributes,
  key: string
): string | null {
  const value = attributes[key]
  return typeof value === 'string' ? value : null
}

export function firstStringAttribute(
  attributes: OtlpAttributes,
  keys: string[]
): string | null {
  for (const key of keys) {
    const value = stringAttribute(attributes, key)
    if (value !== null) return value
  }
  return null
}

export function numericAttribute(
  attributes: OtlpAttributes,
  key: string
): number | null {
  const value = attributes[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

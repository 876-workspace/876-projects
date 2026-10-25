import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import protobuf from 'protobufjs'
import type {
  OtlpAttributes,
  OtlpAttributeValue,
  OtlpLogRecord,
  OtlpScopeRecords,
  OtlpSpan,
} from '@876/projects/runtime/otlp-records'
import { decodeOtlpLogs, decodeOtlpTraces } from '../runtime.otlp.protobuf.js'
import {
  encodeTracesRequest,
  GOLDEN_LOGS,
  GOLDEN_TRACES,
} from './otlp-fixtures.js'

/**
 * Interop oracle for the dependency-free protobuf reader. The same
 * bytes are decoded twice: once by the vendored opentelemetry-proto
 * v1.11.1 definitions through protobufjs, once by the hand reader.
 * The official definitions are the authority; any disagreement is a
 * bug in the hand reader, never in this normalization.
 */

const PROTOS_DIR = fileURLToPath(new URL('../otlp-protos/', import.meta.url))

let root: protobuf.Root

function hex(bytes: Uint8Array | number[]): string {
  return Buffer.from(bytes).toString('hex')
}

function nanos(value: unknown): bigint {
  if (typeof value === 'string') return BigInt(value)
  if (typeof value === 'number') return BigInt(Math.trunc(value))
  throw new Error(`unexpected nanos value: ${String(value)}`)
}

function recordOf(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null)
    throw new Error(`expected message object, got ${String(value)}`)
  return value as Record<string, unknown>
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function anyValue(value: unknown): OtlpAttributeValue | null {
  const message = recordOf(value)
  const kind = message.value
  if (kind === 'stringValue' && typeof message.stringValue === 'string')
    return message.stringValue
  if (kind === 'boolValue' && typeof message.boolValue === 'boolean')
    return message.boolValue
  if (kind === 'intValue') {
    const raw = BigInt(String(message.intValue))
    return raw >= BigInt(Number.MIN_SAFE_INTEGER) &&
      raw <= BigInt(Number.MAX_SAFE_INTEGER)
      ? Number(raw)
      : raw.toString()
  }
  if (kind === 'doubleValue' && typeof message.doubleValue === 'number')
    return message.doubleValue
  if (kind === 'arrayValue')
    return listOf(recordOf(message.arrayValue).values)
      .map(anyValue)
      .filter((item): item is OtlpAttributeValue => item !== null)
  if (kind === 'kvlistValue') {
    const entries: OtlpAttributes = {}
    for (const item of listOf(recordOf(message.kvlistValue).values)) {
      const entry = keyValue(item)
      if (entry) entries[entry[0]] = entry[1]
    }
    return entries
  }
  if (kind === 'bytesValue')
    return new Uint8Array(message.bytesValue as number[])
  return null
}

function keyValue(value: unknown): [string, OtlpAttributeValue] | null {
  const message = recordOf(value)
  if (typeof message.key !== 'string') return null
  const parsed = message.value === undefined ? null : anyValue(message.value)
  return parsed === null ? null : [message.key, parsed]
}

function attributesOf(value: unknown): OtlpAttributes {
  const entries: OtlpAttributes = {}
  for (const item of listOf(value)) {
    const entry = keyValue(item)
    if (entry) entries[entry[0]] = entry[1]
  }
  return entries
}

function oracleSpan(value: unknown): OtlpSpan {
  const message = recordOf(value)
  const status = recordOf(message.status ?? {})
  return {
    traceId:
      message.traceId === undefined ? '' : hex(message.traceId as number[]),
    spanId: message.spanId === undefined ? '' : hex(message.spanId as number[]),
    parentSpanId:
      message.parentSpanId === undefined
        ? null
        : hex(message.parentSpanId as number[]),
    name: typeof message.name === 'string' ? message.name : '',
    startTimeUnixNano:
      message.startTimeUnixNano === undefined
        ? 0n
        : nanos(message.startTimeUnixNano),
    endTimeUnixNano:
      message.endTimeUnixNano === undefined
        ? 0n
        : nanos(message.endTimeUnixNano),
    attributes: attributesOf(message.attributes),
    status: {
      code: typeof status.code === 'number' ? status.code : 0,
      message: typeof status.message === 'string' ? status.message : null,
    },
  }
}

function oracleLog(value: unknown): OtlpLogRecord {
  const message = recordOf(value)
  return {
    timeUnixNano:
      message.timeUnixNano === undefined ? 0n : nanos(message.timeUnixNano),
    observedTimeUnixNano:
      message.observedTimeUnixNano === undefined
        ? null
        : nanos(message.observedTimeUnixNano),
    severityNumber:
      typeof message.severityNumber === 'number'
        ? message.severityNumber
        : null,
    severityText:
      typeof message.severityText === 'string' ? message.severityText : null,
    eventName: typeof message.eventName === 'string' ? message.eventName : null,
    traceId:
      message.traceId === undefined ? null : hex(message.traceId as number[]),
    spanId:
      message.spanId === undefined ? null : hex(message.spanId as number[]),
    attributes: attributesOf(message.attributes),
  }
}

function oracleScopes(
  type: protobuf.Type,
  bytes: Uint8Array,
  signal: 'traces' | 'logs'
): OtlpScopeRecords[] {
  const decoded = type.toObject(type.decode(bytes), {
    longs: String,
    bytes: Array,
    defaults: false,
    oneofs: true,
  }) as Record<string, unknown>
  const resources = listOf(
    decoded[signal === 'traces' ? 'resourceSpans' : 'resourceLogs']
  )
  const scopes: OtlpScopeRecords[] = []
  for (const resource of resources) {
    const container = recordOf(resource)
    const resAttributes = attributesOf(
      recordOf(container.resource ?? {}).attributes
    )
    const groups = listOf(
      container[signal === 'traces' ? 'scopeSpans' : 'scopeLogs']
    )
    for (const group of groups) {
      const current: OtlpScopeRecords = {
        scopeName: null,
        scopeVersion: null,
        resource: { attributes: resAttributes },
        spans: [],
        logs: [],
      }
      const scope = recordOf(group)
      const info = recordOf(scope.scope ?? {})
      if (typeof info.name === 'string') current.scopeName = info.name
      if (typeof info.version === 'string') current.scopeVersion = info.version
      if (signal === 'traces')
        current.spans = listOf(scope.spans).map(oracleSpan)
      else current.logs = listOf(scope.logRecords).map(oracleLog)
      scopes.push(current)
    }
  }
  return scopes
}

beforeAll(async () => {
  root = new protobuf.Root()
  const { join, isAbsolute } = await import('node:path')
  root.resolvePath = (_origin, target) =>
    isAbsolute(target) ? target : join(PROTOS_DIR, target)
  await root.load([
    `${PROTOS_DIR}opentelemetry/proto/collector/trace/v1/trace_service.proto`,
    `${PROTOS_DIR}opentelemetry/proto/collector/logs/v1/logs_service.proto`,
  ])
})

function traceType(): protobuf.Type {
  return root.lookupType(
    'opentelemetry.proto.collector.trace.v1.ExportTraceServiceRequest'
  )
}

function logsType(): protobuf.Type {
  return root.lookupType(
    'opentelemetry.proto.collector.logs.v1.ExportLogsServiceRequest'
  )
}

describe('OTLP protobuf interop', () => {
  it('agrees with the official definitions on the golden traces payload', () => {
    const expected = oracleScopes(traceType(), GOLDEN_TRACES, 'traces')
    expect(decodeOtlpTraces(GOLDEN_TRACES).scopes).toEqual(expected)
    expect(expected).toHaveLength(1)
    expect(expected[0]?.spans).toHaveLength(1)
  })

  it('agrees with the official definitions on the golden logs payload', () => {
    const expected = oracleScopes(logsType(), GOLDEN_LOGS, 'logs')
    expect(decodeOtlpLogs(GOLDEN_LOGS).scopes).toEqual(expected)
    expect(expected).toHaveLength(1)
    expect(expected[0]?.logs).toHaveLength(1)
  })

  it('agrees on rich spans with mixed attribute scalars and parentage', () => {
    const bytes = encodeTracesRequest([
      {
        scopeName: 'interop',
        resourceAttributes: [
          ['service.name', 'codex-cli'],
          ['service.version', '0.162.1'],
        ],
        spans: [
          {
            traceId: 'aa'.repeat(16),
            spanId: 'bb'.repeat(8),
            name: 'codex.tool.call',
            startSeconds: 1000,
            endSeconds: 1005,
            attributes: [
              ['tool.name', 'shell'],
              ['turn.id', 'turn_3'],
              ['http.status_code', 429],
              ['retryable', true],
              ['ratio', 0.5],
            ],
            statusCode: 2,
            statusMessage: 'rate limited',
          },
        ],
      },
    ])
    const expected = oracleScopes(traceType(), bytes, 'traces')
    const actual = decodeOtlpTraces(bytes).scopes
    expect(actual).toEqual(expected)
    expect(actual[0]?.spans[0]?.attributes).toEqual({
      'tool.name': 'shell',
      'turn.id': 'turn_3',
      'http.status_code': 429,
      retryable: true,
      ratio: 0.5,
    })
    expect(actual[0]?.spans[0]?.status).toEqual({
      code: 2,
      message: 'rate limited',
    })
  })
})

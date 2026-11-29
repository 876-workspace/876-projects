import { describe, expect, it } from 'vitest'
import {
  decodeOtlpLogs,
  decodeOtlpTraces,
  discriminateOtlp,
  OtlpDecodeError,
} from '../runtime.otlp.protobuf.js'
import { GOLDEN_LOGS, GOLDEN_TRACES } from './otlp-fixtures.js'

describe('OTLP protobuf decoder', () => {
  it('decodes the golden traces payload', () => {
    const decoded = decodeOtlpTraces(GOLDEN_TRACES)
    expect(decoded.scopes).toHaveLength(1)
    const scope = decoded.scopes[0]!
    expect(scope.resource.attributes).toEqual({
      'service.name': 'codex-cli',
    })
    expect(scope.scopeName).toBe('codex')
    expect(scope.spans).toHaveLength(1)
    expect(scope.spans[0]).toMatchObject({
      traceId: '01010101010101010101010101010101',
      spanId: '0202020202020202',
      name: 'codex.tool.call',
      startTimeUnixNano: 1_000_000_000_000n,
      endTimeUnixNano: 1_002_000_000_000n,
      attributes: { 'tool.name': 'shell' },
      status: { code: 1, message: null },
    })
  })

  it('decodes the golden logs payload without ever reading bodies', () => {
    const decoded = decodeOtlpLogs(GOLDEN_LOGS)
    const scope = decoded.scopes[0]!
    expect(scope.logs).toHaveLength(1)
    expect(scope.logs[0]).toMatchObject({
      timeUnixNano: 1_001_000_000_000n,
      severityNumber: 9,
      severityText: 'info',
      attributes: { sid: 't-42' },
    })
  })

  it('discriminates traces from logs and rejects empty payloads', () => {
    const traces = discriminateOtlp(GOLDEN_TRACES)
    expect(traces).toMatchObject({ signal: 'traces' })
    const logs = discriminateOtlp(GOLDEN_LOGS)
    expect(logs).toMatchObject({ signal: 'logs' })
    expect(discriminateOtlp(new Uint8Array(0))).toEqual({ error: 'empty' })
    expect(discriminateOtlp(new Uint8Array([0x08, 0x01]))).toEqual({
      error: 'empty',
    })
  })

  it('skips unknown fields and fails closed on truncation', () => {
    // Unknown top-level field 99 (varint) then the golden traces.
    const prefixed = Buffer.concat([
      Buffer.from([0x98, 0x06, 0x7b]),
      Buffer.from(GOLDEN_TRACES),
    ])
    expect(decodeOtlpTraces(prefixed).scopes).toHaveLength(1)
    expect(() => decodeOtlpTraces(GOLDEN_TRACES.subarray(0, 10))).toThrow(
      OtlpDecodeError
    )
    expect(() => decodeOtlpTraces(new Uint8Array([0xff]))).toThrow(
      OtlpDecodeError
    )
  })
})

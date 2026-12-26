/**
 * Shared OTLP fixtures. The golden payloads below are hand-encoded from
 * the OTLP field layout (see runtime.otlp.protobuf.test.ts for the
 * annotated oracle). The tiny encoder composes service/route-level
 * cases only; decoder correctness is pinned by the hand goldens, never
 * by this encoder.
 */

function hex(parts: string[]): Uint8Array {
  return Buffer.from(parts.join('').replace(/\s+/g, ''), 'hex')
}

/**
 * Golden ExportTraceServiceRequest, hand-encoded from the OTLP field
 * layout (this annotation is the oracle, not the decoder):
 *
 * 0a 8501                      resource_spans[1], len 133
 *   0a 1d                      resource[1], len 29
 *     0a 1b                    attributes[1] KeyValue, len 27
 *       0a 0c "service.name"   key[1]
 *       12 0b                  value[2] AnyValue, len 11
 *         0a 09 "codex-cli"    string_value[1]
 *   12 64                      scope_spans[2], len 100
 *     0a 07                    scope[1], len 7
 *       0a 05 "codex"          name[1]
 *     12 59                    spans[2] Span, len 89
 *       0a 10 <16 x 01>        trace_id[1]
 *       12 08 <8 x 02>         span_id[2]
 *       2a 0f "codex.tool.call" name[5]
 *       39 <1000s LE>          start_time_unix_nano[7]
 *       41 <1002s LE>          end_time_unix_nano[8]
 *       4a 14                  attributes[9] KeyValue, len 20
 *         0a 09 "tool.name"    key[1]
 *         12 07                value[2], len 7
 *           0a 05 "shell"      string_value[1]
 *       7a 02 18 01            status[15]{code[3]=OK}
 */
export const GOLDEN_TRACES = hex([
  '0a8501',
  '0a1d',
  '0a1b',
  '0a0c',
  '736572766963652e6e616d65', // service.name
  '120b',
  '0a09',
  '636f6465782d636c69', // codex-cli
  '1264',
  '0a07',
  '0a05',
  '636f646578', // codex
  '1259',
  '0a10',
  '01010101010101010101010101010101',
  '1208',
  '0202020202020202',
  '2a0f',
  '636f6465782e746f6f6c2e63616c6c', // codex.tool.call
  '39',
  '0010a5d4e8000000', // 1000s
  '41',
  '00a4da4be9000000', // 1002s
  '4a14',
  '0a09',
  '746f6f6c2e6e616d65', // tool.name
  '1207',
  '0a05',
  '7368656c6c', // shell
  '7a02',
  '1801', // code = OK
])

/**
 * Golden ExportLogsServiceRequest:
 *
 * 0a 4c                        resource_logs[1], len 76
 *   0a 1d                      resource[1] (same service.name block)
 *     ...27 bytes identical...
 *   12 2b                      scope_logs[2], len 43
 *     0a 07 0a 05 "codex"      scope[1]
 *     12 20                    log_records[2] LogRecord, len 32
 *       09 <1001s LE>          time_unix_nano[1]
 *       10 09                  severity_number[2] = INFO(9)
 *       18 04 "info"           severity_text[3]
 *       32 0d                  attributes[6] KeyValue, len 13
 *         0a 03 "sid"          key[1]
 *         12 06                value[2], len 6
 *           0a 04 "t-42"       string_value[1]
 */
export const GOLDEN_LOGS = hex([
  '0a4c',
  '0a1d',
  '0a1b',
  '0a0c',
  '736572766963652e6e616d65',
  '120b',
  '0a09',
  '636f6465782d636c69',
  '122b',
  '0a07',
  '0a05',
  '636f646578',
  '1220',
  '09',
  '00da3f10e9000000', // 1001s
  '1009', // severity_number = 9
  '1a04',
  '696e666f', // info
  '320d',
  '0a03',
  '736964', // sid
  '1206',
  '0a04',
  '742d3432', // t-42
])

// --- Minimal test encoder (service/route cases only) ---

function varint(value: number | bigint): number[] {
  let remaining = BigInt(value)
  const bytes: number[] = []
  for (;;) {
    const chunk = Number(remaining & 0x7fn)
    remaining >>= 7n
    if (remaining === 0n) {
      bytes.push(chunk)
      return bytes
    }
    bytes.push(chunk | 0x80)
  }
}

function tag(field: number, wire: number): number[] {
  return varint((field << 3) | wire)
}

function delimited(field: number, payload: number[]): number[] {
  return [...tag(field, 2), ...varint(payload.length), ...payload]
}

function utf8(text: string): number[] {
  return [...Buffer.from(text, 'utf8')]
}

function fixed64Nano(seconds: number): number[] {
  const buffer = Buffer.alloc(8)
  buffer.writeBigUInt64LE(BigInt(seconds) * 1_000_000_000n)
  return [...buffer]
}

export type FixtureAttribute = [key: string, value: string | number | boolean]

function anyValue(value: string | number | boolean): number[] {
  if (typeof value === 'string') return delimited(1, utf8(value))
  if (typeof value === 'boolean') return [...tag(2, 0), value ? 1 : 0]
  if (Number.isInteger(value)) {
    const raw = value < 0 ? (1n << 64n) + BigInt(value) : BigInt(value)
    return [...tag(3, 0), ...varint(raw)]
  }
  const buffer = Buffer.alloc(8)
  buffer.writeDoubleLE(value)
  return [...tag(4, 1), ...buffer]
}

function keyValue(key: string, value: string | number | boolean): number[] {
  return [...delimited(1, utf8(key)), ...delimited(2, anyValue(value))]
}

export type FixtureSpan = {
  traceId?: string
  spanId?: string
  name: string
  startSeconds: number
  endSeconds: number
  attributes?: FixtureAttribute[]
  statusCode?: number
  statusMessage?: string | null
}

export function encodeSpan(span: FixtureSpan): number[] {
  const traceId = [...Buffer.from(span.traceId ?? '01'.repeat(16), 'hex')]
  const spanId = [...Buffer.from(span.spanId ?? '02'.repeat(8), 'hex')]
  const out = [
    ...delimited(1, traceId),
    ...delimited(2, spanId),
    ...delimited(5, utf8(span.name)),
    ...tag(7, 1),
    ...fixed64Nano(span.startSeconds),
    ...tag(8, 1),
    ...fixed64Nano(span.endSeconds),
  ]
  for (const [key, value] of span.attributes ?? [])
    out.push(...delimited(9, keyValue(key, value)))
  const status: number[] = []
  if (span.statusMessage != null)
    status.push(...delimited(2, utf8(span.statusMessage)))
  status.push(...tag(3, 0), ...varint(span.statusCode ?? 1))
  out.push(...delimited(15, status))
  return out
}

export type FixtureScope = {
  scopeName?: string
  resourceAttributes?: FixtureAttribute[]
  spans?: FixtureSpan[]
}

export function encodeTracesRequest(scopes: FixtureScope[]): Uint8Array {
  const out: number[] = []
  for (const scope of scopes) {
    const resource: number[] = []
    for (const [key, value] of scope.resourceAttributes ?? [])
      resource.push(...delimited(1, keyValue(key, value)))
    const scopeSpans: number[] = [
      ...delimited(1, delimited(1, utf8(scope.scopeName ?? 'test'))),
    ]
    for (const span of scope.spans ?? [])
      scopeSpans.push(...delimited(2, encodeSpan(span)))
    out.push(
      ...delimited(1, [...delimited(1, resource), ...delimited(2, scopeSpans)])
    )
  }
  return new Uint8Array(out)
}

export type FixtureLog = {
  timeSeconds: number
  body?: string
  attributes: FixtureAttribute[]
}

/** An ExportLogsServiceRequest: time[1], body[5] and attributes[6] of a record. */
export function encodeLogsRequest(
  resourceAttributes: FixtureAttribute[],
  logs: FixtureLog[]
): Uint8Array {
  const resource = resourceAttributes.flatMap(([key, value]) =>
    delimited(1, keyValue(key, value))
  )
  const records = logs.flatMap((log) =>
    delimited(2, [
      ...tag(1, 1),
      ...fixed64Nano(log.timeSeconds),
      ...(log.body ? delimited(5, anyValue(log.body)) : []),
      ...log.attributes.flatMap(([key, value]) =>
        delimited(6, keyValue(key, value))
      ),
    ])
  )
  return new Uint8Array(
    delimited(1, [...delimited(1, resource), ...delimited(2, records)])
  )
}

/** The same request as JSON, where a 64-bit number is a text. */
export function jsonLogsRequest(
  resourceAttributes: FixtureAttribute[],
  logs: FixtureLog[]
): Uint8Array {
  const attribute = ([key, value]: FixtureAttribute) => ({
    key,
    value:
      typeof value === 'string'
        ? { stringValue: value }
        : typeof value === 'boolean'
          ? { boolValue: value }
          : Number.isInteger(value)
            ? { intValue: String(value) }
            : { doubleValue: value },
  })
  return Buffer.from(
    JSON.stringify({
      resourceLogs: [
        {
          resource: { attributes: resourceAttributes.map(attribute) },
          scopeLogs: [
            {
              scope: { name: 'com.anthropic.claude_code.events' },
              logRecords: logs.map((log) => ({
                timeUnixNano: `${log.timeSeconds}000000000`,
                ...(log.body ? { body: { stringValue: log.body } } : {}),
                attributes: log.attributes.map(attribute),
              })),
            },
          ],
        },
      ],
    })
  )
}

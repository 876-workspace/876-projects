import type {
  OtlpAttributes,
  OtlpAttributeValue,
  OtlpLogRecord,
  OtlpResource,
  OtlpScopeRecords,
  OtlpSpan,
} from '@876/projects/runtime/otlp-records'

/**
 * Minimal OTLP/HTTP protobuf reader. Decodes only the supported logs
 * and traces fields; everything else is skipped at the wire level, so
 * a malicious or drifted payload cannot smuggle content through
 * unknown fields. No protobuf dependency: the wire format is stable
 * and the supported surface is deliberately narrow.
 */

export class OtlpDecodeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OtlpDecodeError'
  }
}

export const OTLP_MAX_RECORDS = 2000
const MAX_DEPTH = 8
const MAX_STRING_BYTES = 64 * 1024

const WIRE_VARINT = 0
const WIRE_FIXED64 = 1
const WIRE_LENGTH_DELIMITED = 2
const WIRE_START_GROUP = 3
const WIRE_END_GROUP = 4
const WIRE_FIXED32 = 5

class Reader {
  offset = 0

  constructor(private readonly bytes: Uint8Array) {}

  get exhausted(): boolean {
    return this.offset >= this.bytes.length
  }

  private need(count: number): void {
    if (this.offset + count > this.bytes.length)
      throw new OtlpDecodeError('truncated protobuf payload')
  }

  readByte(): number {
    this.need(1)
    return this.bytes[this.offset++] as number
  }

  readVarint(): bigint {
    let result = 0n
    for (let shift = 0n; shift < 70n; shift += 7n) {
      const byte = this.readByte()
      result |= BigInt(byte & 0x7f) << shift
      if ((byte & 0x80) === 0) return result
    }
    throw new OtlpDecodeError('varint overruns 64 bits')
  }

  readFixed64(): bigint {
    this.need(8)
    const view = new DataView(
      this.bytes.buffer,
      this.bytes.byteOffset + this.offset,
      8
    )
    this.offset += 8
    return view.getBigUint64(0, true)
  }

  readFixed32(): number {
    this.need(4)
    const view = new DataView(
      this.bytes.buffer,
      this.bytes.byteOffset + this.offset,
      4
    )
    this.offset += 4
    return view.getUint32(0, true)
  }

  readDouble(): number {
    this.need(8)
    const view = new DataView(
      this.bytes.buffer,
      this.bytes.byteOffset + this.offset,
      8
    )
    this.offset += 8
    return view.getFloat64(0, true)
  }

  readBytes(): Uint8Array {
    const length = this.readVarint()
    if (length > BigInt(this.bytes.length))
      throw new OtlpDecodeError('length prefix exceeds payload')
    const end = this.offset + Number(length)
    if (end > this.bytes.length)
      throw new OtlpDecodeError('truncated length-delimited field')
    const slice = this.bytes.subarray(this.offset, end)
    this.offset = end
    return slice
  }

  readString(): string {
    const bytes = this.readBytes()
    if (bytes.length > MAX_STRING_BYTES)
      throw new OtlpDecodeError('string field exceeds size cap')
    return Buffer.from(bytes).toString('utf8')
  }

  skipField(wireType: number): void {
    switch (wireType) {
      case WIRE_VARINT:
        this.readVarint()
        return
      case WIRE_FIXED64:
        this.readFixed64()
        return
      case WIRE_LENGTH_DELIMITED:
        this.readBytes()
        return
      case WIRE_FIXED32:
        this.readFixed32()
        return
      case WIRE_START_GROUP: {
        for (;;) {
          const tag = Number(this.readVarint())
          const innerWire = tag & 0x07
          if (innerWire === WIRE_END_GROUP) return
          this.skipField(innerWire)
        }
      }
      case WIRE_END_GROUP:
        throw new OtlpDecodeError('unexpected protobuf group end')
      default:
        throw new OtlpDecodeError(`unknown wire type ${wireType}`)
    }
  }

  subReader(): Reader {
    return new Reader(this.readBytes())
  }
}

type FieldHandler = (
  reader: Reader,
  wireType: number,
  field: number
) => void

function readMessage(bytes: Uint8Array, onField: FieldHandler): void {
  const reader = new Reader(bytes)
  while (!reader.exhausted) {
    const tag = Number(reader.readVarint())
    const field = tag >>> 3
    const wireType = tag & 0x07
    if (field === 0) throw new OtlpDecodeError('field number zero')
    onField(reader, wireType, field)
  }
}

function messageHandler(
  handlers: Record<number, (reader: Reader) => void>
): FieldHandler {
  return (reader, wireType, field) => {
    const handler = handlers[field]
    if (!handler) {
      reader.skipField(wireType)
      return
    }
    handler(reader)
  }
}

function hex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('hex')
}

function anyValue(bytes: Uint8Array, depth: number): OtlpAttributeValue | null {
  if (depth > MAX_DEPTH) throw new OtlpDecodeError('any-value nests too deep')
  let value: OtlpAttributeValue | null = null
  readMessage(
    bytes,
    messageHandler({
      1: (reader) => {
        value = reader.readString()
      },
      2: (reader) => {
        value = reader.readVarint() !== 0n
      },
      3: (reader) => {
        const raw = reader.readVarint()
        // int64 two's complement.
        const signed = raw >= 1n << 63n ? raw - (1n << 64n) : raw
        value =
          signed >= BigInt(Number.MIN_SAFE_INTEGER) &&
          signed <= BigInt(Number.MAX_SAFE_INTEGER)
            ? Number(signed)
            : signed.toString()
      },
      4: (reader) => {
        value = reader.readDouble()
      },
      5: (reader) => {
        const items: OtlpAttributeValue[] = []
        readMessage(
          reader.readBytes(),
          messageHandler({
            1: (inner) => {
              const item = anyValue(inner.readBytes(), depth + 1)
              if (item !== null) items.push(item)
            },
          })
        )
        value = items
      },
      6: (reader) => {
        value = keyValueList(reader.readBytes(), depth + 1)
      },
      7: (reader) => {
        value = reader.readBytes()
      },
    })
  )
  return value
}

function keyValueList(bytes: Uint8Array, depth: number): OtlpAttributes {
  const attributes: OtlpAttributes = {}
  readMessage(
    bytes,
    messageHandler({
      1: (reader) => {
        const entry = keyValue(reader.readBytes(), depth)
        if (entry) attributes[entry[0]] = entry[1]
      },
    })
  )
  return attributes
}

function keyValue(
  bytes: Uint8Array,
  depth: number
): [string, OtlpAttributeValue] | null {
  let key: string | null = null
  let value: OtlpAttributeValue | null = null
  readMessage(
    bytes,
    messageHandler({
      1: (reader) => {
        key = reader.readString()
      },
      2: (reader) => {
        value = anyValue(reader.readBytes(), depth)
      },
    })
  )
  return key === null || value === null ? null : [key, value]
}

function resource(bytes: Uint8Array): OtlpResource {
  const attributes: OtlpAttributes = {}
  readMessage(
    bytes,
    messageHandler({
      1: (reader) => {
        const entry = keyValue(reader.readBytes(), 0)
        if (entry) attributes[entry[0]] = entry[1]
      },
    })
  )
  return { attributes }
}

function spanStatus(bytes: Uint8Array): { code: number; message: string | null } {
  let code = 0
  let message: string | null = null
  readMessage(
    bytes,
    messageHandler({
      2: (reader) => {
        message = reader.readString()
      },
      3: (reader) => {
        code = Number(reader.readVarint())
      },
    })
  )
  return { code, message }
}

function span(bytes: Uint8Array): OtlpSpan {
  let traceId = ''
  let spanId = ''
  let parentSpanId: string | null = null
  let name = ''
  let startTimeUnixNano = 0n
  let endTimeUnixNano = 0n
  const attributes: OtlpAttributes = {}
  let status = { code: 0, message: null as string | null }
  readMessage(
    bytes,
    messageHandler({
      1: (reader) => {
        traceId = hex(reader.readBytes())
      },
      2: (reader) => {
        spanId = hex(reader.readBytes())
      },
      4: (reader) => {
        parentSpanId = hex(reader.readBytes())
      },
      5: (reader) => {
        name = reader.readString()
      },
      7: (reader) => {
        startTimeUnixNano = reader.readFixed64()
      },
      8: (reader) => {
        endTimeUnixNano = reader.readFixed64()
      },
      9: (reader) => {
        const entry = keyValue(reader.readBytes(), 0)
        if (entry) attributes[entry[0]] = entry[1]
      },
      15: (reader) => {
        status = spanStatus(reader.readBytes())
      },
    })
  )
  return {
    traceId,
    spanId,
    parentSpanId,
    name,
    startTimeUnixNano,
    endTimeUnixNano,
    attributes,
    status,
  }
}

function logRecord(bytes: Uint8Array): OtlpLogRecord {
  let timeUnixNano = 0n
  let observedTimeUnixNano: bigint | null = null
  let severityNumber: number | null = null
  let severityText: string | null = null
  let eventName: string | null = null
  let traceId: string | null = null
  let spanId: string | null = null
  const attributes: OtlpAttributes = {}
  readMessage(
    bytes,
    messageHandler({
      1: (reader) => {
        timeUnixNano = reader.readFixed64()
      },
      2: (reader) => {
        severityNumber = Number(reader.readVarint())
      },
      3: (reader) => {
        severityText = reader.readString()
      },
      // Field 5 (body) is deliberately never read: bodies are content.
      6: (reader) => {
        const entry = keyValue(reader.readBytes(), 0)
        if (entry) attributes[entry[0]] = entry[1]
      },
      9: (reader) => {
        traceId = hex(reader.readBytes())
      },
      10: (reader) => {
        spanId = hex(reader.readBytes())
      },
      11: (reader) => {
        observedTimeUnixNano = reader.readFixed64()
      },
      12: (reader) => {
        eventName = reader.readString()
      },
    })
  )
  return {
    timeUnixNano,
    observedTimeUnixNano,
    severityNumber,
    severityText,
    eventName,
    traceId,
    spanId,
    attributes,
  }
}

function scope(
  bytes: Uint8Array
): { name: string | null; version: string | null } {
  let name: string | null = null
  let version: string | null = null
  readMessage(
    bytes,
    messageHandler({
      1: (reader) => {
        name = reader.readString()
      },
      2: (reader) => {
        version = reader.readString()
      },
    })
  )
  return { name, version }
}

export type DecodedOtlp = {
  scopes: OtlpScopeRecords[]
}

function emptyScope(): OtlpScopeRecords {
  return {
    scopeName: null,
    scopeVersion: null,
    resource: { attributes: {} },
    spans: [],
    logs: [],
  }
}

function guardRecordCount(count: number): void {
  if (count > OTLP_MAX_RECORDS)
    throw new OtlpDecodeError(
      `payload exceeds ${OTLP_MAX_RECORDS} records; split the batch`
    )
}

/** Decode an ExportTraceServiceRequest payload. */
export function decodeOtlpTraces(bytes: Uint8Array): DecodedOtlp {
  const scopes: OtlpScopeRecords[] = []
  let records = 0
  readMessage(
    bytes,
    messageHandler({
      1: (reader) => {
        let res: OtlpResource = { attributes: {} }
        const batch: OtlpScopeRecords[] = []
        readMessage(
          reader.readBytes(),
          messageHandler({
            1: (inner) => {
              res = resource(inner.readBytes())
            },
            2: (inner) => {
              const current = emptyScope()
              readMessage(
                inner.readBytes(),
                messageHandler({
                  1: (deep) => {
                    const parsed = scope(deep.readBytes())
                    current.scopeName = parsed.name
                    current.scopeVersion = parsed.version
                  },
                  2: (deep) => {
                    records += 1
                    guardRecordCount(records)
                    current.spans.push(span(deep.readBytes()))
                  },
                })
              )
              batch.push(current)
            },
          })
        )
        for (const current of batch) {
          current.resource = res
          scopes.push(current)
        }
      },
    })
  )
  return { scopes }
}

/** Decode an ExportLogsServiceRequest payload. */
export function decodeOtlpLogs(bytes: Uint8Array): DecodedOtlp {
  const scopes: OtlpScopeRecords[] = []
  let records = 0
  readMessage(
    bytes,
    messageHandler({
      1: (reader) => {
        let res: OtlpResource = { attributes: {} }
        const batch: OtlpScopeRecords[] = []
        readMessage(
          reader.readBytes(),
          messageHandler({
            1: (inner) => {
              res = resource(inner.readBytes())
            },
            2: (inner) => {
              const current = emptyScope()
              readMessage(
                inner.readBytes(),
                messageHandler({
                  1: (deep) => {
                    const parsed = scope(deep.readBytes())
                    current.scopeName = parsed.name
                    current.scopeVersion = parsed.version
                  },
                  2: (deep) => {
                    records += 1
                    guardRecordCount(records)
                    current.logs.push(logRecord(deep.readBytes()))
                  },
                })
              )
              batch.push(current)
            },
          })
        )
        for (const current of batch) {
          current.resource = res
          scopes.push(current)
        }
      },
    })
  )
  return { scopes }
}

function validSpan(record: OtlpSpan): boolean {
  return (
    record.traceId.length > 0 &&
    record.spanId.length > 0 &&
    (record.startTimeUnixNano !== 0n || record.endTimeUnixNano !== 0n)
  )
}

function validLog(record: OtlpLogRecord): boolean {
  return record.timeUnixNano !== 0n
}

export type OtlpSignal = 'traces' | 'logs'

export type DiscriminatedOtlp =
  | { signal: OtlpSignal; decoded: DecodedOtlp }
  | { error: 'empty' | 'ambiguous' }

/**
 * Discriminate one OTLP/HTTP payload. A wrong-schema decode can yield
 * phantom records, so each candidate record must carry minimum
 * meaningful content; exactly one non-empty signal wins.
 */
export function discriminateOtlp(bytes: Uint8Array): DiscriminatedOtlp {
  let traces: DecodedOtlp | null = null
  let logs: DecodedOtlp | null = null
  try {
    traces = decodeOtlpTraces(bytes)
  } catch {
    traces = null
  }
  try {
    logs = decodeOtlpLogs(bytes)
  } catch {
    logs = null
  }
  const traceCount =
    traces?.scopes.reduce(
      (total, scope) => total + scope.spans.filter(validSpan).length,
      0
    ) ?? 0
  const logCount =
    logs?.scopes.reduce(
      (total, scope) => total + scope.logs.filter(validLog).length,
      0
    ) ?? 0
  if (traceCount > 0 && logCount === 0)
    return { signal: 'traces', decoded: traces as DecodedOtlp }
  if (logCount > 0 && traceCount === 0)
    return { signal: 'logs', decoded: logs as DecodedOtlp }
  if (traceCount === 0 && logCount === 0) return { error: 'empty' }
  return { error: 'ambiguous' }
}

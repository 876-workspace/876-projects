import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'

import type { UsageObservationInput } from '@876/projects'

/** One request or turn that a tool recorded, as sent to the usage ledger. */
export type UsageRecord = UsageObservationInput & {
  source: 'transcript' | 'harness-output'
}

export type UsageCount = number | null

/**
 * A token count of a session file: null when the tool did not report it,
 * undefined when the value cannot be a count.
 */
export function readCount(raw: unknown): UsageCount | undefined {
  if (raw === undefined || raw === null) return null
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0
    ? raw
    : undefined
}

export function largerCount(
  a: UsageCount | undefined,
  b: UsageCount | undefined
): UsageCount {
  if (a == null || b == null) return a ?? b ?? null
  return Math.max(a, b)
}

/**
 * A part that does not fit its count is unknown. The server refuses the whole
 * batch of a record whose parts are larger than their sum.
 */
export function fitParts<
  T extends Pick<
    UsageRecord,
    | 'inputTokens'
    | 'cachedInputTokens'
    | 'cacheWrite5mTokens'
    | 'outputTokens'
    | 'reasoningTokens'
  >,
>(counts: T): T {
  const { inputTokens: input, outputTokens: output } = counts
  const cache =
    (counts.cachedInputTokens ?? 0) + (counts.cacheWrite5mTokens ?? 0)
  return {
    ...counts,
    ...(input != null && cache > input
      ? { cachedInputTokens: null, cacheWrite5mTokens: null }
      : {}),
    ...(output != null && (counts.reasoningTokens ?? 0) > output
      ? { reasoningTokens: null }
      : {}),
  }
}

/** Unix seconds of a line's own time, or the fallback. */
export function readObservedAt(raw: unknown, fallback: number): number {
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw)
    if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed / 1000)
  } else if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0)
    return Math.floor(raw > 1e11 ? raw / 1000 : raw)
  return fallback
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

/** Reads the lines of one file. Returns false for a line that cannot be read. */
export type UsageLineReader = (line: string) => boolean

/** Turns the files of one session into its requests, however often each is seen. */
export type SessionFileParser = {
  /** Only a line with one of these texts is worth parsing. */
  markers: string[]
  /** Called when a file is read from its start. */
  openFile(file: { agentId: string | null }): UsageLineReader
  /** The requests so far. The last read also has what waited for a later line. */
  records(final: boolean): UsageRecord[]
  /** The tool's own total, when the files hold one. */
  toolTotal(): number | null
}

type FilePosition = {
  offset: number
  read: UsageLineReader
  skipped: number
  skippedLogged: boolean
}

export type SessionReadState = {
  parser: SessionFileParser
  files: Map<string, FilePosition>
}

const NEWLINE = 0x0a

/**
 * Hands every complete line after `offset` to `onLine` and returns where the
 * next read starts. A last line without its line end waits for the next read,
 * unless this one is the last.
 */
async function readLines(input: {
  path: string
  offset: number
  markers: string[]
  final: boolean
  onLine: (line: string) => void
}): Promise<number> {
  const markers = input.markers.map((marker) => Buffer.from(marker))
  let offset = input.offset
  let parts: Buffer[] = []
  const handle = (bytes: Buffer) => {
    if (markers.some((marker) => bytes.includes(marker)))
      input.onLine(bytes.toString('utf8'))
  }
  for await (const data of createReadStream(input.path, { start: offset })) {
    const chunk = data as Buffer
    let start = 0
    for (;;) {
      const end = chunk.indexOf(NEWLINE, start)
      if (end < 0) break
      parts.push(chunk.subarray(start, end))
      const line = parts.length === 1 ? parts[0]! : Buffer.concat(parts)
      parts = []
      offset += line.length + 1
      handle(line)
      start = end + 1
    }
    if (start < chunk.length) parts.push(chunk.subarray(start))
  }
  if (input.final && parts.length > 0) {
    const line = Buffer.concat(parts)
    offset += line.length
    handle(line)
  }
  return offset
}

/** Reads what was added to the files since the last call. */
export async function readSessionFiles(input: {
  state: SessionReadState
  files: readonly { path: string; agentId: string | null }[]
  final: boolean
  /** Told once per file that some of its lines could not be read. */
  onSkipped: (count: number) => void
}): Promise<void> {
  const { state } = input
  for (const file of input.files) {
    const size = (await stat(file.path).catch(() => null))?.size
    if (size === undefined) continue
    let position = state.files.get(file.path)
    if (!position || size < position.offset) {
      position = {
        offset: 0,
        read: state.parser.openFile({ agentId: file.agentId }),
        skipped: 0,
        skippedLogged: position?.skippedLogged ?? false,
      }
      state.files.set(file.path, position)
    }
    const current = position
    current.offset = await readLines({
      path: file.path,
      offset: current.offset,
      markers: state.parser.markers,
      final: input.final,
      onLine: (line) => {
        if (!current.read(line)) current.skipped += 1
      },
    })
    if (current.skipped > 0 && !current.skippedLogged) {
      current.skippedLogged = true
      input.onSkipped(current.skipped)
    }
  }
}

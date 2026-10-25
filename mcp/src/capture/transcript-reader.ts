import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'

import type { TranscriptInspection } from './types.js'

export const TRANSCRIPT_MAX_BYTES = 50 * 1024 * 1024

export type TranscriptRead = {
  bytes: Buffer
  byteSize: number
  incomplete: boolean
}

export type TranscriptChunkRead = TranscriptRead & {
  nextOffset: number
}

export function transcriptCheckpointIsCurrent(
  previous: { offset: number; byteSize: number; mtimeMs: number } | undefined,
  fileSize: number,
  mtimeMs: number
) {
  return Boolean(
    previous &&
    previous.offset >= fileSize &&
    previous.byteSize === fileSize &&
    previous.mtimeMs === mtimeMs
  )
}

/** Reads at most the configured V1 cap; a huge native file cannot exhaust memory. */
export async function readTranscript(
  path: string,
  maxBytes = TRANSCRIPT_MAX_BYTES
): Promise<TranscriptRead> {
  const file = await stat(path)
  const limit = Math.max(1, Math.min(maxBytes, TRANSCRIPT_MAX_BYTES))
  const chunks: Buffer[] = []
  let total = 0
  const stream = createReadStream(path, { start: 0, end: limit - 1 })
  for await (const chunk of stream) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    chunks.push(bytes)
    total += bytes.byteLength
  }
  return {
    bytes: Buffer.concat(chunks, total),
    byteSize: total,
    incomplete: file.size > limit,
  }
}

/** Reads appended transcript data, waiting for partial lines unless one line exceeds the chunk cap. */
export async function readTranscriptChunk(
  path: string,
  startOffset: number,
  maxBytes = TRANSCRIPT_MAX_BYTES,
  flushFinalLine = false
): Promise<TranscriptChunkRead> {
  const file = await stat(path)
  const offset = Math.max(0, Math.min(startOffset, file.size))
  const limit = Math.max(1, Math.min(maxBytes, TRANSCRIPT_MAX_BYTES))
  const available = file.size - offset
  if (available === 0)
    return {
      bytes: Buffer.alloc(0),
      byteSize: 0,
      incomplete: false,
      nextOffset: offset,
    }

  const chunks: Buffer[] = []
  let total = 0
  const stream = createReadStream(path, {
    start: offset,
    end: offset + Math.min(available, limit) - 1,
  })
  for await (const chunk of stream) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    chunks.push(bytes)
    total += bytes.byteLength
  }
  let bytes = Buffer.concat(chunks, total)
  const exceedsLimit = available > limit
  if (bytes.at(-1) !== 0x0a && (!flushFinalLine || exceedsLimit)) {
    const lastNewline = bytes.lastIndexOf(0x0a)
    // A single native record can exceed the per-artifact cap. Split that
    // record across immutable chunks so capture can still make progress; the
    // human reader can concatenate chunks before parsing the native format.
    bytes =
      lastNewline < 0
        ? exceedsLimit
          ? bytes
          : Buffer.alloc(0)
        : bytes.subarray(0, lastNewline + 1)
  }

  return {
    bytes,
    byteSize: bytes.byteLength,
    incomplete: false,
    nextOffset: offset + bytes.byteLength,
  }
}

function unixSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value))
    return value > 10_000_000_000 ? Math.floor(value / 1000) : Math.floor(value)
  if (typeof value === 'string') {
    const numeric = Number(value)
    if (Number.isFinite(numeric) && value.trim())
      return numeric > 10_000_000_000
        ? Math.floor(numeric / 1000)
        : Math.floor(numeric)
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? null : Math.floor(parsed / 1000)
  }
  return null
}

function isMessage(value: Record<string, unknown>) {
  const role = value.role ?? value.speaker ?? value.author
  if (
    typeof role === 'string' &&
    /^(user|assistant|system|tool|developer)$/i.test(role)
  )
    return true
  const type = value.type
  return (
    typeof type === 'string' &&
    /^(user|assistant|system|message|response_item)$/i.test(type) &&
    ('message' in value || 'content' in value || 'role' in value)
  )
}

function timestampOf(value: Record<string, unknown>): number | null {
  return unixSeconds(
    value.timestamp ??
      value.created_at ??
      value.createdAt ??
      value.time ??
      value.at
  )
}

/** Unknown harness formats remain capturable as opaque text with count zero. */
export function inspectTranscript(bytes: Uint8Array): TranscriptInspection {
  const text = Buffer.from(bytes).toString('utf8')
  let messageCount = 0
  const timestamps: number[] = []
  let sourceFormatVersion: string | null = null
  let sawJson = false

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    try {
      const value: unknown = JSON.parse(line)
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue
      sawJson = true
      const record = value as Record<string, unknown>
      if (isMessage(record)) messageCount += 1
      const timestamp = timestampOf(record)
      if (timestamp !== null) timestamps.push(timestamp)
      const version =
        record.version ?? record.format_version ?? record.schema_version
      if (typeof version === 'string' || typeof version === 'number')
        sourceFormatVersion ??= String(version).slice(0, 100)
    } catch {
      // Keep unknown or unstable formats as opaque artifacts.
    }
  }

  timestamps.sort((left, right) => left - right)
  return {
    messageCount,
    startedAt: timestamps[0] ?? null,
    endedAt: timestamps.at(-1) ?? null,
    sourceFormatVersion,
    format: sawJson ? 'jsonl' : 'text',
  }
}

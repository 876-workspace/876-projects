import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'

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

/** Reads appended file bytes, waiting for partial lines unless one line exceeds the chunk cap. */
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
  if (available === 0) {
    return {
      bytes: Buffer.alloc(0),
      byteSize: 0,
      incomplete: false,
      nextOffset: offset,
    }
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
    // A single native record can exceed the chunk cap. Split that record across
    // chunks so tailing can still make progress; consumers can join chunks.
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

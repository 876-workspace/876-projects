import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  inspectTranscript,
  readTranscriptChunk,
  transcriptCheckpointIsCurrent,
} from './transcript-reader.js'

let temporaryDirectory: string

afterEach(async () => {
  if (temporaryDirectory)
    await rm(temporaryDirectory, { recursive: true, force: true })
})

describe('transcript inspection', () => {
  it('counts parseable JSONL messages and reads timestamp bounds', () => {
    const bytes = Buffer.from(
      [
        JSON.stringify({
          type: 'user',
          message: 'hello',
          timestamp: 1_800_000_000,
        }),
        JSON.stringify({
          role: 'assistant',
          content: 'world',
          timestamp: 1_800_000_050,
        }),
      ].join('\n')
    )
    expect(inspectTranscript(bytes)).toEqual({
      messageCount: 2,
      startedAt: 1_800_000_000,
      endedAt: 1_800_000_050,
      sourceFormatVersion: null,
      format: 'jsonl',
    })
  })

  it('keeps unknown formats opaque with an unknown message count', () => {
    expect(
      inspectTranscript(Buffer.from('native conversation format\nno parser'))
    ).toEqual({
      messageCount: 0,
      startedAt: null,
      endedAt: null,
      sourceFormatVersion: null,
      format: 'text',
    })
  })

  it('tails only complete lines and flushes the last line at session end', async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), '876-transcript-chunk-'))
    const path = join(temporaryDirectory, 'transcript.jsonl')
    await writeFile(path, 'first\nsecond\nthird')

    const first = await readTranscriptChunk(path, 0, 8)
    const second = await readTranscriptChunk(path, first.nextOffset, 8)
    const last = await readTranscriptChunk(path, second.nextOffset, 8, true)

    expect(first.bytes.toString()).toBe('first\n')
    expect(second.bytes.toString()).toBe('second\n')
    expect(last.bytes.toString()).toBe('third')
    expect(last.nextOffset).toBe(Buffer.byteLength('first\nsecond\nthird'))
  })

  it('retries an incomplete tail even when the file size did not change', async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), '876-transcript-tail-'))
    const path = join(temporaryDirectory, 'transcript.jsonl')
    await writeFile(path, 'complete\npartial')

    const checkpoint = await readTranscriptChunk(path, 0, 100)
    expect(checkpoint.bytes.toString()).toBe('complete\n')
    const file = await stat(path)
    expect(
      transcriptCheckpointIsCurrent(
        {
          offset: checkpoint.nextOffset,
          byteSize: file.size,
          mtimeMs: file.mtimeMs,
        },
        file.size,
        file.mtimeMs
      )
    ).toBe(false)

    const final = await readTranscriptChunk(
      path,
      checkpoint.nextOffset,
      100,
      true
    )
    expect(final.bytes.toString()).toBe('partial')
    expect(final.nextOffset).toBe(Buffer.byteLength('complete\npartial'))
  })

  it('advances across a native record larger than the chunk limit', async () => {
    temporaryDirectory = await mkdtemp(
      join(tmpdir(), '876-transcript-large-record-')
    )
    const path = join(temporaryDirectory, 'transcript.jsonl')
    await writeFile(path, 'abcdefghij\n')

    const first = await readTranscriptChunk(path, 0, 5)
    const second = await readTranscriptChunk(path, first.nextOffset, 5)
    const last = await readTranscriptChunk(path, second.nextOffset, 5)

    expect(first.bytes.toString()).toBe('abcde')
    expect(second.bytes.toString()).toBe('fghij')
    expect(last.bytes.toString()).toBe('\n')
    expect(last.nextOffset).toBe(Buffer.byteLength('abcdefghij\n'))
  })
})

import { describe, expect, it } from 'vitest'

import { inspectTranscript } from './transcript-reader.js'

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
})

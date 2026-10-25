import { describe, expect, it } from 'vitest'

import { serializeTraceEvent, toTraceEvent } from './trace-writer.js'

describe('trace event serialization', () => {
  it('writes bounded tool metadata and omits tool payloads', () => {
    const line = serializeTraceEvent(
      toTraceEvent({
        harness: 'codex-cli',
        event: 'tool-finish',
        nativeSessionId: 'native-1',
        timestamp: 1_800_000_000,
        metadata: {
          toolName: 'shell',
          durationMs: 20,
          success: true,
          toolOutput: 'private output',
          input: 'private input',
        },
      })
    )
    expect(line).toContain('"name":"shell"')
    expect(line).toContain('"durationMs":20')
    expect(line).not.toContain('private output')
    expect(line).not.toContain('private input')
  })
})

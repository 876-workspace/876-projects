import { PassThrough } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { readHookStdin } from './hook-stdin.js'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

// Regression: PROJ-1588, a check was skipped when the call arrived slowly.
describe('readHookStdin', () => {
  it('waits for a call that arrives in two parts, 400 milliseconds apart', async () => {
    const stream = new PassThrough()
    const read = readHookStdin(stream)
    // The first part ends on a brace that does not close the document.
    stream.write('{"tool_input":{"content":"a\\"}"}')
    await vi.advanceTimersByTimeAsync(400)
    stream.write(',"tool_name":"Edit"}')

    await expect(read).resolves.toBe(
      '{"tool_input":{"content":"a\\"}"},"tool_name":"Edit"}'
    )
  })

  it('gives up after 300 milliseconds when nothing arrives', async () => {
    let read: string | undefined
    void readHookStdin(new PassThrough()).then((data) => {
      read = data
    })
    await vi.advanceTimersByTimeAsync(299)
    expect(read).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(read).toBe('')
  })

  it('gives up after 1.5 seconds on a call that never closes', async () => {
    const stream = new PassThrough()
    const read = readHookStdin(stream)
    stream.write('{"tool_name":')
    await vi.advanceTimersByTimeAsync(1500)

    await expect(read).resolves.toBe('{"tool_name":')
  })
})

import { describe, expect, it, vi } from 'vitest'
import { createOpencodePresenceObserver } from './opencode-presence'

describe('OpenCode native activity observation', () => {
  it('pauses renewal at idle and resumes the same capability on actual busy work', () => {
    let isActive: () => boolean = () => false
    const stop = vi.fn()
    const start = vi.fn((active: () => boolean) => {
      isActive = active
      return stop
    })
    const observer = createOpencodePresenceObserver({
      sessionId: 'native',
      start,
    })
    const event = (type: string) => ({
      type: 'session.status',
      properties: { sessionID: 'native', status: { type } },
    })
    observer.observe(event('busy'))
    expect(start).toHaveBeenCalledTimes(1)
    expect(isActive()).toBe(true)
    observer.observe(event('idle'))
    expect(isActive()).toBe(false)
    observer.observe(event('busy'))
    expect(isActive()).toBe(true)
    expect(start).toHaveBeenCalledTimes(1)
    observer.stop()
    expect(isActive()).toBe(false)
    expect(stop).toHaveBeenCalledTimes(1)
    observer.observe(event('busy'))
    expect(start).toHaveBeenCalledTimes(1)
  })
  it('ignores unrelated sessions and message/tool payloads', () => {
    const start = vi.fn(() => vi.fn())
    const observer = createOpencodePresenceObserver({
      sessionId: 'native',
      start,
    })
    observer.observe({
      type: 'session.status',
      properties: { sessionID: 'other', status: { type: 'busy' } },
    })
    observer.observe({
      type: 'message.updated',
      properties: { sessionID: 'native', status: { type: 'busy' } },
    })
    observer.observe({
      type: 'tool.execute.before',
      properties: { sessionID: 'native' },
    })
    expect(start).not.toHaveBeenCalled()
  })
})

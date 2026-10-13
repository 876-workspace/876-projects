import { afterEach, expect, it, vi } from 'vitest'
import { createOpencodeTaskAdapter, opencodeTaskSnapshot } from './opencode'

const event = (title = 'Build card') => ({
  type: 'todo.updated',
  properties: {
    sessionID: 'native-1',
    todos: [
      {
        id: 'todo-1',
        content: title,
        status: 'in_progress',
        priority: 'high',
        prompt: 'private',
        reasoning: 'private',
        tool: { secret: true },
      },
    ],
  },
})
afterEach(() => vi.useRealTimers())

it('whitelists task metadata and rejects unrelated sessions, payloads and invalid identities', () => {
  expect(opencodeTaskSnapshot(event(), 'native-1')).toEqual([
    {
      externalTaskId: 'todo-1',
      title: 'Build card',
      status: 'in-progress',
      position: 0,
    },
  ])
  expect(opencodeTaskSnapshot(event(), 'other')).toBeNull()
  expect(
    opencodeTaskSnapshot(
      { type: 'message.updated', properties: event().properties },
      'native-1'
    )
  ).toBeNull()
  const duplicate = event()
  duplicate.properties.todos.push(duplicate.properties.todos[0]!)
  expect(opencodeTaskSnapshot(duplicate, 'native-1')).toBeNull()
  expect(opencodeTaskSnapshot(event('x'.repeat(301)), 'native-1')).toBeNull()
  expect(
    opencodeTaskSnapshot(
      {
        type: 'todo.updated',
        properties: { sessionID: 'native-1', todos: [] },
      },
      'native-1'
    )
  ).toEqual([])
})

it('coalesces bursts, preserves stable IDs on rename and hash-gates successful snapshots', async () => {
  vi.useFakeTimers()
  const send = vi.fn().mockResolvedValue(true)
  const adapter = createOpencodeTaskAdapter({
    externalSessionId: 'native-1',
    sessionId: 'hses_1',
    send,
    warn: vi.fn(),
  })
  adapter.observe(event('First'))
  adapter.observe(event('Latest'))
  expect(send).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(250)
  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0]![0]).toMatchObject({
    source: { sessionId: 'hses_1' },
    tasks: [{ externalTaskId: 'todo-1', title: 'Latest' }],
  })
  adapter.observe(event('Latest'))
  await vi.advanceTimersByTimeAsync(250)
  expect(send).toHaveBeenCalledTimes(1)
  adapter.observe(event('Renamed'))
  await vi.advanceTimersByTimeAsync(250)
  expect(send.mock.calls[1]![0].tasks[0].externalTaskId).toBe('todo-1')
  adapter.stop()
})

it('does not block or retry-loop after transport errors and cancels queued work on stop', async () => {
  vi.useFakeTimers()
  const send = vi.fn().mockRejectedValue(new Error('private transport detail'))
  const warn = vi.fn()
  const adapter = createOpencodeTaskAdapter({
    externalSessionId: 'native-1',
    sessionId: 'hses_1',
    send,
    warn,
  })
  expect(() => adapter.observe(event())).not.toThrow()
  await vi.advanceTimersByTimeAsync(10000)
  expect(send).toHaveBeenCalledTimes(1)
  expect(warn).toHaveBeenCalledWith()
  send.mockResolvedValue(true)
  adapter.observe(event())
  await vi.advanceTimersByTimeAsync(250)
  expect(send).toHaveBeenCalledTimes(2)
  adapter.observe(event('Canceled pending send'))
  adapter.stop()
  await vi.advanceTimersByTimeAsync(250)
  expect(send).toHaveBeenCalledTimes(2)
})

import { describe, expect, it } from 'vitest'
import type { ActiveDeliveryScope } from '@/types/active-delivery-stream'
import { createActiveDeliveryScopeStream } from './active-delivery-stream'

function scope(
  overrides: Partial<ActiveDeliveryScope> = {}
): ActiveDeliveryScope {
  return {
    object: 'active-delivery-scope',
    scope: {
      kind: 'milestone',
      id: 'milestone_1',
      key: 'PROJ-PH1',
      title: 'V1',
      status: 'active',
    },
    project: { id: 'project_1', key: 'PROJ', name: '876 Projects' },
    deliveryState: 'waiting',
    presence: {
      state: 'offline',
      liveAgentCount: 0,
      liveRunCount: 0,
      lastActivityAt: null,
    },
    progress: {
      issueTotal: 2,
      issueCompleted: 0,
      issueActive: 0,
      issueBlocked: 0,
      percent: 0,
    },
    currentWork: [],
    currentWorkHasMore: false,
    lastCompletedIssue: null,
    nextIssue: null,
    cycle: null,
    latestActivityAt: null,
    ...overrides,
  }
}

function frame(value: Uint8Array) {
  return new TextDecoder().decode(value)
}

async function readNext(reader: ReadableStreamDefaultReader<Uint8Array>) {
  const result = await reader.read()
  return result.done ? '' : frame(result.value)
}

async function waitForStreamSample() {
  await new Promise((resolve) => setTimeout(resolve, 10))
}

describe('ActiveDeliveryScope SSE stream', () => {
  it('sends retry configuration and a complete initial snapshot first', async () => {
    const stream = createActiveDeliveryScopeStream({
      initialScopes: [scope()],
      readScopes: async () => [scope()],
      signal: new AbortController().signal,
      sampleMs: 1_000,
    })
    const reader = stream.getReader()

    expect(await readNext(reader)).toContain('retry: 1000')
    const snapshot = await readNext(reader)
    expect(snapshot).toContain('event: snapshot')
    expect(snapshot).toContain('"kind":"milestone"')
    await reader.cancel()
  })

  it('upserts a Milestone scope in place when child Issue content changes', async () => {
    let calls = 0
    const stream = createActiveDeliveryScopeStream({
      initialScopes: [scope()],
      readScopes: async () => {
        calls++
        return [
          scope({
            progress: {
              issueTotal: 2,
              issueCompleted: 1,
              issueActive: 0,
              issueBlocked: 0,
              percent: 50,
            },
          }),
        ]
      },
      signal: new AbortController().signal,
      sampleMs: 100,
    })
    const reader = stream.getReader()
    await readNext(reader)
    await readNext(reader)
    const pending = readNext(reader)
    await new Promise((resolve) => setTimeout(resolve, 110))
    const update = await pending

    expect(calls).toBeGreaterThan(0)
    expect(update).toContain('event: upsert')
    expect(update).toContain('"kind":"milestone"')
    await reader.cancel()
  })

  it('does not emit an event for an unchanged scope sample', async () => {
    const stream = createActiveDeliveryScopeStream({
      initialScopes: [scope()],
      readScopes: async () => [scope()],
      signal: new AbortController().signal,
      sampleMs: 1,
    })
    const reader = stream.getReader()
    await readNext(reader)
    await readNext(reader)
    const pending = readNext(reader)
    await waitForStreamSample()
    await reader.cancel()
    expect(await pending).toBe('')
  })

  it('uses keepalive comments for transport liveness and degrades after repeated read failures', async () => {
    const keepaliveStream = createActiveDeliveryScopeStream({
      initialScopes: [],
      readScopes: async () => [],
      signal: new AbortController().signal,
      sampleMs: 1,
      keepaliveMs: 0,
    })
    const keepaliveReader = keepaliveStream.getReader()
    await readNext(keepaliveReader)
    await readNext(keepaliveReader)
    const commentPending = readNext(keepaliveReader)
    await waitForStreamSample()
    expect(await commentPending).toContain(': keepalive')
    await keepaliveReader.cancel()

    const failingStream = createActiveDeliveryScopeStream({
      initialScopes: [],
      readScopes: async () => {
        throw new Error('upstream unavailable')
      },
      signal: new AbortController().signal,
      sampleMs: 1,
      keepaliveMs: 60_000,
    })
    const failingReader = failingStream.getReader()
    await readNext(failingReader)
    await readNext(failingReader)
    const degradedPending = readNext(failingReader)
    await waitForStreamSample()
    expect(await degradedPending).toContain('event: degraded')
  })

  it('closes when the request is aborted and when the bounded stream lifetime expires', async () => {
    const abort = new AbortController()
    const aborted = createActiveDeliveryScopeStream({
      initialScopes: [],
      readScopes: async () => [],
      signal: abort.signal,
      sampleMs: 1_000,
    }).getReader()
    await readNext(aborted)
    await readNext(aborted)
    const done = readNext(aborted)
    abort.abort()
    expect(await done).toBe('')

    const bounded = createActiveDeliveryScopeStream({
      initialScopes: [],
      readScopes: async () => [],
      signal: new AbortController().signal,
      sampleMs: 1,
      maxAgeMs: 5,
    }).getReader()
    await readNext(bounded)
    await readNext(bounded)
    const ending = readNext(bounded)
    await waitForStreamSample()
    expect(await ending).toBe('')
  })
})

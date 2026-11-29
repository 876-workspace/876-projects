import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import type { ExecutionTimelineContract } from '@876/projects/contracts'
import { deliveryClient } from '@/lib/client/delivery'
import '@/app/globals.css'
import { RuntimeTimeline } from './runtime-timeline.js'

it('browses 1200 runtime items on mobile across a turn boundary without duplicates', async () => {
  const turn = {
    object: 'projects.execution-turn' as const,
    id: 'turn',
    executionId: 'exec',
    nativeTurnId: 'native',
    startedAt: 0,
    endedAt: 1200,
    stopReason: 'completed',
    provenance: 'native-log' as const,
  }
  const page = (offset: number): ExecutionTimelineContract => ({
    executionId: 'exec',
    runId: 'run',
    turns: [turn],
    entries: Array.from({ length: 200 }, (_, index) => ({
      entry: 'item' as const,
      item: {
        object: 'projects.execution-item' as const,
        id: `item_${offset + index}`,
        executionId: 'exec',
        turnId: 'turn',
        kind: 'command' as const,
        title: `Tool ${offset + index} with a long native runtime label`,
        status: 'completed' as const,
        startedAt: offset + index,
        endedAt: offset + index + 1,
        durationMs: 1000,
        safeAttributes: {},
        contentRef: null,
        provenance: 'native-log' as const,
        modelCall: null,
      },
    })),
    hasMore: offset < 1000,
    nextCursor: offset < 1000 ? `${offset + 200}` : null,
  })
  const fetch = vi
    .spyOn(deliveryClient, 'runtimeTimeline')
    .mockImplementation(async (_id, cursor) => ({
      data: page(Number(cursor)),
      error: null,
    }))
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const user = userEvent.setup()
  const button = (text: string) =>
    [...host.querySelectorAll('button')].find((node) =>
      node.textContent?.includes(text)
    )!
  try {
    root.render(<RuntimeTimeline timeline={page(0)} />)
    await expect
      .poll(() => host.querySelector('button[aria-expanded]'))
      .toBeTruthy()
    await user.click(button('Turn'))
    expect(host.textContent).toContain('Tool 0 with')
    for (let index = 0; index < 5; index++) {
      await user.click(button('Load more history'))
      await expect
        .poll(() => host.textContent)
        .toContain(`of ${(index + 2) * 200} loaded`)
    }
    while (button('Show more')) await user.click(button('Show more'))
    expect(host.textContent).toContain('Tool 1199 with')
    expect(host.querySelectorAll('li').length).toBeLessThanOrEqual(101)
    expect(host.querySelectorAll('button[aria-expanded]').length).toBe(1)
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      window.innerWidth
    )
    await user.click(button('Previous entries'))
    expect(host.textContent).toContain('Tool 1000 with')
    expect(fetch).toHaveBeenCalledTimes(5)
  } finally {
    root.unmount()
    host.remove()
    fetch.mockRestore()
  }
})

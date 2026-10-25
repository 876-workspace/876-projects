import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ExecutionTimelineContract } from '@876/projects/contracts'
import { RuntimeAnalytics } from './runtime-analytics.js'

afterEach(cleanup)

function timeline(): ExecutionTimelineContract {
  return {
    executionId: 'agex_1',
    runId: 'imprun_1',
    turns: [],
    entries: [
      {
        entry: 'item',
        item: {
          object: 'projects.execution-item',
          id: 'exitem_1',
          executionId: 'agex_1',
          turnId: null,
          kind: 'command',
          title: 'bash',
          status: 'failed',
          startedAt: 1010,
          endedAt: 1020,
          durationMs: null,
          safeAttributes: {},
          contentRef: null,
          provenance: 'native-log',
          modelCall: null,
        },
      },
      {
        entry: 'item',
        item: {
          object: 'projects.execution-item',
          id: 'exitem_2',
          executionId: 'agex_1',
          turnId: null,
          kind: 'model_call',
          title: 'spark',
          status: 'completed',
          startedAt: 1020,
          endedAt: 1040,
          durationMs: null,
          safeAttributes: {},
          contentRef: null,
          provenance: 'native-log',
          modelCall: {
            object: 'projects.model-call',
            itemId: 'exitem_2',
            model: 'spark',
            tokensIn: 10,
            tokensOut: 20,
            tokensCached: null,
            latencyMs: 20000,
            costUsd: 0.01,
            statusCode: null,
          },
        },
      },
    ],
    nextCursor: null,
    hasMore: false,
  }
}

describe('RuntimeAnalytics', () => {
  it('summarizes items, failures, time, and usage', () => {
    render(<RuntimeAnalytics timeline={timeline()} />)
    expect(screen.getByText('Analytics')).toBeTruthy()
    expect(screen.getByText('command 1 · model_call 1')).toBeTruthy()
    expect(screen.getByText('10 / 20')).toBeTruthy()
  })

  it('renders nothing without items', () => {
    const data = timeline()
    data.entries = []
    const { container } = render(<RuntimeAnalytics timeline={data} />)
    expect(container.textContent).toBe('')
  })
})

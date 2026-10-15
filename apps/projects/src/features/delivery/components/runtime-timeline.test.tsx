import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ExecutionTimelineContract } from '@876/projects/contracts'
import { RuntimeTimeline } from './runtime-timeline'

afterEach(cleanup)

function timeline(): ExecutionTimelineContract {
  return {
    executionId: 'agex_1',
    runId: 'imprun_1',
    turns: [
      {
        object: 'projects.execution-turn',
        id: 'exturn_1',
        executionId: 'agex_1',
        nativeTurnId: 'turn_1',
        startedAt: 1000,
        endedAt: 1100,
        stopReason: 'completed',
        provenance: 'native-log',
      },
    ],
    entries: [
      {
        entry: 'item',
        item: {
          object: 'projects.execution-item',
          id: 'exitem_1',
          executionId: 'agex_1',
          turnId: 'exturn_1',
          kind: 'command',
          title: 'bash',
          status: 'completed',
          startedAt: 1010,
          endedAt: 1020,
          durationMs: null,
          safeAttributes: { toolName: 'bash' },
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
          startedAt: 1300,
          endedAt: 1320,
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
      {
        entry: 'semantic',
        id: 'verification:verchk_1',
        occurredAt: 1400,
        title: 'Verified: unit',
        status: 'completed',
        source: 'verification',
        executionId: 'agex_1',
      },
    ],
    nextCursor: null,
    hasMore: false,
  }
}

describe('RuntimeTimeline', () => {
  it('collapses turns by default and expands on toggle', () => {
    render(<RuntimeTimeline timeline={timeline()} />)
    expect(screen.queryByText('bash')).toBeNull()
    expect(screen.getByText(/Turn/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Turn/ }))
    expect(screen.getByText('bash')).toBeTruthy()
  })

  it('renders quiet gaps between distant entries', () => {
    render(<RuntimeTimeline timeline={timeline()} />)
    // 1020 -> 1300 gap reads quiet; semantic entry always visible.
    expect(screen.getAllByText(/Quiet/).length).toBeGreaterThan(0)
    expect(screen.getByText('Verified: unit')).toBeTruthy()
  })

  it('filters entries by kind group', () => {
    render(<RuntimeTimeline timeline={timeline()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Semantic' }))
    expect(screen.queryByText('Verified: unit')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Semantic' }))
    expect(screen.getByText('Verified: unit')).toBeTruthy()
  })

  it('pages long entry lists incrementally', () => {
    const data = timeline()
    const many = Array.from({ length: 150 }, (_, index) => ({
      entry: 'semantic' as const,
      id: `verification:verchk_${index}`,
      occurredAt: 1400 + index,
      title: `Verified: check ${index}`,
      status: 'completed' as const,
      source: 'verification' as const,
      executionId: 'agex_1',
    }))
    data.entries = [...data.entries, ...many]
    render(<RuntimeTimeline timeline={data} />)
    expect(screen.getByText(/Show more/)).toBeTruthy()
    expect(screen.queryByText('Verified: check 149')).toBeNull()
    fireEvent.click(screen.getByText(/Show more/))
    expect(screen.getByText('Verified: check 149')).toBeTruthy()
  })
})

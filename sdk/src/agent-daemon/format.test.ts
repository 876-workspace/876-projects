import { describe, expect, it } from 'vitest'

import {
  formatChildLines,
  formatDuration,
  formatWaitLine,
  formatWaitTimeout,
  type ChildStatus,
} from './format.js'

const child = (change: Partial<ChildStatus> = {}): ChildStatus => ({
  taskId: 'task_1',
  status: 'running',
  route: 'codex/gpt',
  briefKey: 'B-1',
  startedAt: 0,
  summary: 'working',
  report: null,
  endReason: null,
  pendingQuestion: false,
  ...change,
})

describe('status lines', () => {
  it('formats durations', () => {
    expect(formatDuration(5_000)).toBe('5s')
    expect(formatDuration(125_000)).toBe('2m 5s')
    expect(formatDuration(3_900_000)).toBe('1h 5m')
  })

  it('prints the child line and its detail line', () => {
    expect(formatChildLines(child(), 61_000)).toEqual([
      'task_1  running  codex/gpt  Brief B-1  1m 1s  working',
      '  report: none   review: not reviewed   next: wait',
    ])
  })

  it('points at the recovery report and diff for a synthetic report', () => {
    const [, detail] = formatChildLines(
      child({
        status: 'exited',
        report: { id: 'rpt_1', status: 'partial', synthetic: true },
      }),
      0
    )
    expect(detail).toBe(
      '  report: rpt_1 (partial, synthetic)   review: not reviewed   next: review recovery report and diff'
    )
  })

  it('asks the orchestrator to answer a pending question first', () => {
    expect(formatChildLines(child({ pendingQuestion: true }), 0)[1]).toContain(
      'next: answer question'
    )
  })

  it('names the startup failure code', () => {
    expect(
      formatChildLines(
        child({ status: 'startup_failed', endReason: 'auth' }),
        0
      )[1]
    ).toContain('next: fix environment: auth')
  })

  it('prints the wait line and the timeout line', () => {
    expect(
      formatWaitLine({
        executionId: 'agex_1',
        runtimeStatus: 'exited',
        endReason: null,
        reportId: 'rpt_1',
      })
    ).toBe('agex_1 exited reason=none report=rpt_1')
    expect(formatWaitTimeout(90_000, 2)).toBe(
      'timeout after 1m 30s; children still running: 2'
    )
  })
})

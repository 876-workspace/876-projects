import { describe, expect, it } from 'vitest'

import {
  formatChildLines,
  formatDuration,
  formatWaitLine,
  formatWaitTimeout,
  type ChildStatus,
} from './format.js'

const child = (change: Partial<ChildStatus> = {}): ChildStatus => ({
  executionId: 'agex_1',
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

  it('prints the pending question and the command that answers it', () => {
    const lines = formatChildLines(
      child({
        pendingQuestion: true,
        pendingQuestions: [
          {
            requestId: 'dar_1',
            capability: 'issue.read',
            issueId: 'iss_7',
            reason: 'Need the acceptance criteria',
          },
        ],
      }),
      0
    )
    expect(lines).toContain(
      '  question dar_1: issue.read on iss_7: Need the acceptance criteria'
    )
    expect(lines.at(-1)).toBe(
      '  answer: access_request.grant requestId=dar_1 approve=true (or approve=false to deny)'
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

  it('shows the one-line cause instead of unknown', () => {
    const line = (endDetail: string | null) =>
      formatChildLines(
        child({ status: 'startup_failed', endReason: 'crashed', endDetail }),
        0
      )[1]
    expect(line('Error: payment is past due')).toContain(
      'next: fix account: Account subscription refused (billing)'
    )
    expect(line('boom: disk exploded')).toContain(
      'next: fix environment: boom: disk exploded'
    )
    expect(line('cannot be used with root/sudo privileges')).toContain(
      'fix environment: Root launch refused'
    )
  })

  it('prints the wait line and the timeout line', () => {
    expect(
      formatWaitLine({
        executionId: 'agex_1',
        runtimeStatus: 'startup_failed',
        endReason: 'command-not-accepted',
        endDetail: 'powerhouse did not accept the command within 90s',
        reportId: null,
      })
    ).toBe(
      'agex_1 startup_failed reason=command-not-accepted report=none\npowerhouse did not accept the command within 90s'
    )
    expect(
      formatWaitLine({
        executionId: 'agex_1',
        runtimeStatus: 'exited',
        endReason: null,
        reportId: 'rpt_1',
      })
    ).toBe('agex_1 exited reason=none report=rpt_1')
    expect(
      formatWaitLine({
        executionId: 'agex_2',
        runtimeStatus: 'stalled',
        endReason: 'usage-limit',
        waitReason: 'quota-exhausted',
        endDetail: 'Account quota exhausted.',
        reportId: null,
      })
    ).toBe(
      'agex_2 stalled reason=quota-exhausted report=none\nAccount quota exhausted.'
    )
    expect(
      formatWaitLine({
        executionId: 'agex_3',
        runtimeStatus: 'reported',
        endReason: 'completed',
        waitReason: 'report-final',
        reportId: 'rpt_final',
      })
    ).toBe('agex_3 reported reason=report-final report=rpt_final')
    expect(formatWaitTimeout(90_000, 2)).toBe(
      'timeout after 1m 30s; children still running: 2'
    )
  })
})

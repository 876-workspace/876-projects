import { describe, expect, it } from 'vitest'
import {
  executionNoticeSchema,
  executionNoticeListSchema,
  markNoticesSeenResultSchema,
  formatNoticeBlock,
  formatNoticeTime,
  type ExecutionNotice,
} from './notices.js'

describe('ExecutionNotice SDK contracts', () => {
  it('parses valid execution notice and enforces 2000 char max summary', () => {
    const valid = {
      id: 'exntc_123',
      tenantId: 'tenant_1',
      recipientExecutionId: 'agex_parent',
      subjectExecutionId: 'agex_child',
      kind: 'child.connected',
      summary:
        'claude/claude-3-7-sonnet worker on Brief P2 (itask_1): connected and working.',
      payload: { childExecutionId: 'agex_child' },
      dedupeKey: 'connected:agex_child',
      createdAt: 1700000000,
      seenAt: null,
    }

    const parsed = executionNoticeSchema.parse(valid)
    expect(parsed.id).toBe('exntc_123')
    expect(parsed.summary).toBe(valid.summary)
    expect(parsed.kind).toBe('child.connected')

    const tooLong = {
      ...valid,
      summary: 'a'.repeat(2001),
    }
    expect(() => executionNoticeSchema.parse(tooLong)).toThrow()
  })

  it('parses notice list schema', () => {
    const list = {
      object: 'list' as const,
      data: [
        {
          id: 'exntc_1',
          recipientExecutionId: 'agex_parent',
          subjectExecutionId: null,
          kind: 'route.suspended',
          summary:
            'route claude|*|claude-3-7-sonnet: suspended until 22:35 UTC (quota reached).',
          payload: { scopeKey: 'claude|*|claude-3-7-sonnet' },
          dedupeKey:
            'route:claude|*|claude-3-7-sonnet:suspended:1700003600:agex_parent',
          createdAt: 1700000000,
          seenAt: null,
        },
      ],
      has_more: false,
      total_count: 1,
      url: '/v1/organizations/org/delivery/executions/agex_parent/notices',
    }

    const parsed = executionNoticeListSchema.parse(list)
    expect(parsed.data).toHaveLength(1)
    expect(parsed.data[0].kind).toBe('route.suspended')
  })

  it('parses mark seen result', () => {
    const result = {
      seen: ['exntc_1', 'exntc_2'],
      count: 2,
    }
    const parsed = markNoticesSeenResultSchema.parse(result)
    expect(parsed.seen).toEqual(['exntc_1', 'exntc_2'])
    expect(parsed.count).toBe(2)
  })
})

const sampleNotice = (
  id: string,
  createdAt: number,
  summary = 'claude/sonnet worker on Brief P2 (task_1): connected and working.'
): ExecutionNotice => ({
  id,
  tenantId: 'tenant_1',
  recipientExecutionId: 'agex_parent_1',
  subjectExecutionId: 'task_1',
  kind: 'child.connected',
  summary,
  payload: {},
  dedupeKey: `connected:${id}`,
  createdAt,
  seenAt: null,
})

describe('notice block formatting', () => {
  describe('formatNoticeTime', () => {
    it('formats today as HH:MM UTC', () => {
      // 2026-11-09 14:23:00 UTC = 1794234180
      const nowMs = Date.UTC(2026, 10, 9, 15, 0, 0)
      const ts = Math.floor(Date.UTC(2026, 10, 9, 14, 23, 0) / 1000)
      expect(formatNoticeTime(ts, nowMs)).toBe('14:23 UTC')
    })

    it('formats another day as YYYY-MM-DD HH:MM UTC', () => {
      const nowMs = Date.UTC(2026, 10, 9, 15, 0, 0)
      const ts = Math.floor(Date.UTC(2026, 10, 8, 14, 23, 0) / 1000)
      expect(formatNoticeTime(ts, nowMs)).toBe('2026-11-08 14:23 UTC')
    })
  })

  describe('formatNoticeBlock', () => {
    it('returns empty string for empty notices', () => {
      expect(formatNoticeBlock([])).toBe('')
    })

    it('formats ≤ 5 notices without count line', () => {
      const nowMs = Date.UTC(2026, 10, 9, 12, 0, 0)
      const ts = Math.floor(nowMs / 1000)
      const notices = [
        sampleNotice(
          'n1',
          ts,
          'worker on Brief A (t1): connected and working.'
        ),
        sampleNotice('n2', ts, 'worker on Brief B (t2): available again.'),
      ]
      const block = formatNoticeBlock(notices, nowMs)
      expect(block).toBe(
        '876 notices:\n' +
          '- 12:00 UTC worker on Brief A (t1): connected and working.\n' +
          '- 12:00 UTC worker on Brief B (t2): available again.'
      )
    })

    it('formats > 5 notices with first 5 and count line', () => {
      const nowMs = Date.UTC(2026, 10, 9, 12, 0, 0)
      const ts = Math.floor(nowMs / 1000)
      const notices = Array.from({ length: 7 }, (_, i) =>
        sampleNotice(`n${i}`, ts, `worker ${i}: message ${i}`)
      )
      const block = formatNoticeBlock(notices, nowMs)
      const lines = block.split('\n')
      expect(lines).toHaveLength(7) // '876 notices:' + 5 notice lines + '(+2 more: call projects_read resource delegation)'
      expect(lines[0]).toBe('876 notices:')
      expect(lines[1]).toContain('worker 0: message 0')
      expect(lines[5]).toContain('worker 4: message 4')
      expect(lines[6]).toBe('(+2 more: call projects_read resource delegation)')
    })
  })

  it('counts omitted notices in the more line', () => {
    const nowMs = Date.UTC(2026, 10, 9, 12, 0, 0)
    const ts = Math.floor(nowMs / 1000)
    const block = formatNoticeBlock([sampleNotice('n1', ts, 'a: b.')], nowMs, 3)
    expect(block).toBe(
      '876 notices:\n- 12:00 UTC a: b.\n(+3 more: call projects_read resource delegation)'
    )
  })
})

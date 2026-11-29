import { describe, expect, it } from 'vitest'
import { DELIVERY_EVENT_TYPES } from '@876/projects/contracts'
import { formatDeliveryEventLabel, humanizeEventText } from './event-display.js'

describe('formatDeliveryEventLabel', () => {
  it('covers every canonical delivery event type', () => {
    for (const type of DELIVERY_EVENT_TYPES) {
      const label = formatDeliveryEventLabel(type)
      expect(label).not.toContain('.')
      expect(label).not.toContain('-changed')
      expect(label[0]).toBe(label[0]?.toLocaleUpperCase())
    }
  })

  it('uses reviewed sentence-style labels for known types', () => {
    expect(formatDeliveryEventLabel('execution.started')).toBe(
      'Execution started'
    )
    expect(
      formatDeliveryEventLabel('execution.runtime-attribution-changed')
    ).toBe('Runtime attribution changed')
    expect(formatDeliveryEventLabel('execution.delegated')).toBe(
      'Worker delegated'
    )
    expect(formatDeliveryEventLabel('verification.created')).toBe(
      'Verification created'
    )
    expect(formatDeliveryEventLabel('report.submitted')).toBe(
      'Report submitted'
    )
  })

  it('humanizes unknown types without leaking raw identifiers', () => {
    expect(formatDeliveryEventLabel('execution.some-new-state')).toBe(
      'Execution some new state'
    )
    expect(humanizeEventText('run.status_changed')).toBe('Run status changed')
    expect(formatDeliveryEventLabel('constructor')).toBe('Constructor')
    expect(formatDeliveryEventLabel('__proto__')).toBe('Proto')
  })
})

import { describe, expect, it } from 'vitest'
import { formatDeliveryEventLabel, humanizeEventText } from './event-display.js'

describe('formatDeliveryEventLabel', () => {

  it('humanizes unknown types without leaking raw identifiers', () => {
    expect(formatDeliveryEventLabel('execution.some-new-state')).toBe(
      'Execution some new state'
    )
    expect(humanizeEventText('run.status_changed')).toBe('Run status changed')
    expect(formatDeliveryEventLabel('constructor')).toBe('Constructor')
    expect(formatDeliveryEventLabel('__proto__')).toBe('Proto')
  })
})

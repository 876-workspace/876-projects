import { describe, expect, it } from 'vitest'
import { formatReasoningEffortLabel } from './reasoning-label'

describe('formatReasoningEffortLabel', () => {

  it('matches known efforts case-insensitively and trims whitespace', () => {
    expect(formatReasoningEffortLabel('  XHIGH ')).toBe('XHigh')
    expect(formatReasoningEffortLabel('Low')).toBe('Low')
  })

  it('humanizes unknown values conservatively', () => {
    expect(formatReasoningEffortLabel('very-high')).toBe('Very High')
    expect(formatReasoningEffortLabel('extreme_focus')).toBe('Extreme Focus')
    expect(formatReasoningEffortLabel('constructor')).toBe('Constructor')
    expect(formatReasoningEffortLabel('__proto__')).toBe('Proto')
  })
})

import { describe, expect, it } from 'vitest'
import {
  formatReasoningEffortLabel,
  reasoningEffortOrdinal,
} from './reasoning-label'

describe('formatReasoningEffortLabel', () => {
  it.each([
    ['none', 'None'],
    ['minimal', 'Minimal'],
    ['low', 'Low'],
    ['medium', 'Medium'],
    ['high', 'High'],
    ['xhigh', 'XHigh'],
    ['max', 'Max'],
    ['ultra', 'Ultra'],
  ])('formats a known effort %s as %s', (value, label) => {
    expect(formatReasoningEffortLabel(value)).toBe(label)
  })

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
  it('keeps every known level distinct without ranking unknown strings', () => {
    expect(
      ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'].map(
        reasoningEffortOrdinal
      )
    ).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(reasoningEffortOrdinal('future-level')).toBeUndefined()
  })
})

import { describe, expect, it } from 'vitest'

import { fallbackSessionTitle } from './delivery.execution-service.js'

describe('fallbackSessionTitle', () => {
  it('prefers explicit, then Brief, Task, and Issue titles', () => {
    expect(fallbackSessionTitle('Mine', 'Brief', 'Task', 'Issue')).toBe('Mine')
    expect(fallbackSessionTitle(null, 'Brief', 'Task', 'Issue')).toBe('Brief')
    expect(fallbackSessionTitle(undefined, '  ', 'Task', 'Issue')).toBe('Task')
    expect(fallbackSessionTitle(null, null, undefined, 'Issue')).toBe('Issue')
  })
  it('normalises whitespace, bounds length and never invents a title', () => {
    expect(fallbackSessionTitle('  a \n b ')).toBe('a b')
    expect(fallbackSessionTitle('x'.repeat(300))).toHaveLength(200)
    expect(fallbackSessionTitle(null, undefined, '')).toBeNull()
  })
})

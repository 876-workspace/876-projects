import { describe, expect, it } from 'vitest'
import { formatTrailers, parseTrailers, stampMessage } from './provenance'

describe('commit trailers', () => {
  it('parses execution and informational admission trailers', () => {
    expect(parseTrailers('feat: x\n\nbody\n')).toBeNull()
    expect(
      parseTrailers(
        'feat: x\n\n876-Execution: agex_1\n876-Admission: admitted\n'
      )
    ).toEqual({ executionId: 'agex_1', admission: 'admitted' })
    expect(parseTrailers('x\n\n876-Execution:   agex_2  \n')).toEqual({
      executionId: 'agex_2',
      admission: null,
    })
  })

  it('stamps idempotently without duplicating', () => {
    const stamped = stampMessage('feat: x\n', 'agex_1', 'admitted')
    expect(stamped).toBe(
      'feat: x\n\n876-Execution: agex_1\n876-Admission: admitted\n'
    )
    expect(stampMessage(stamped, 'agex_1', 'admitted')).toBe(stamped)
    expect(stampMessage(stamped, 'agex_other', null)).toBe(stamped)
    expect(formatTrailers('agex_1', null)).toBe('876-Execution: agex_1')
  })
})

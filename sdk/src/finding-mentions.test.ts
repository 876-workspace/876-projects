import { describe, expect, it } from 'vitest'
import { parseFindingMentions } from './finding-mentions.js'

describe('parseFindingMentions', () => {
  it('parses label and id forms', () => {
    expect(
      parseFindingMentions('See [[finding:F01]] and [[finding:rfind_abc123]].')
    ).toEqual([
      { raw: '[[finding:F01]]', ref: 'F01', kind: 'label' },
      { raw: '[[finding:rfind_abc123]]', ref: 'rfind_abc123', kind: 'id' },
    ])
  })

  it('deduplicates repeated mentions', () => {
    expect(
      parseFindingMentions('[[finding:F01]] then [[finding:F01]] again')
    ).toHaveLength(1)
  })

  it('ignores unknown or malformed forms', () => {
    expect(
      parseFindingMentions(
        '[[finding:]] [[decision:D01]] [finding:F01] [[finding:a b]]'
      )
    ).toEqual([])
  })
})

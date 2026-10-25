import { describe, expect, it } from 'vitest'

import { stripMentionTokens } from '../mentions.js'

describe('stripMentionTokens', () => {
  it('renders mention tokens as plain @labels', () => {
    expect(
      stripMentionTokens(
        'This is a test @[Raheem McDonald](user:user_695d45c54a374f0a570003e15668891)'
      )
    ).toBe('This is a test @Raheem McDonald')
  })

  it('leaves ordinary markdown links untouched', () => {
    expect(stripMentionTokens('[docs](https://example.test/docs)')).toBe(
      '[docs](https://example.test/docs)'
    )
  })
})

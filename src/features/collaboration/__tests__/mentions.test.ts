import { describe, expect, it } from 'vitest'

import { stripMentionTokens } from '../mentions.js'

describe('stripMentionTokens', () => {
  it('renders mention tokens as plain @labels', () => {
    expect(
      stripMentionTokens(
        'This is a test @[Alex Example](user:user_example)'
      )
    ).toBe('This is a test @Alex Example')
  })

  it('leaves ordinary markdown links untouched', () => {
    expect(stripMentionTokens('[docs](https://example.test/docs)')).toBe(
      '[docs](https://example.test/docs)'
    )
  })
})

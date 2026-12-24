import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { commentContentShape, isCommentContent } from './comment-content.js'

const schema = z
  .strictObject({ ...commentContentShape(10) })
  .refine(isCommentContent)

describe('comment content boundary', () => {

  it('rejects mixed, missing, and mismatched payloads', () => {
    expect(schema.safeParse({}).success).toBe(false)
    expect(
      schema.safeParse({ body: 'hi', contentFormat: 'richdoc' }).success
    ).toBe(false)
    expect(
      schema.safeParse({
        body: 'hi',
        contentFormat: 'richdoc',
        content: {},
      }).success
    ).toBe(false)
    expect(schema.safeParse({ content: {} }).success).toBe(false)
    expect(schema.safeParse({ contentFormat: 'richdoc' }).success).toBe(false)
    expect(
      schema.safeParse({ body: 'way too long here', contentFormat: 'markdown' })
        .success
    ).toBe(false)
  })
})

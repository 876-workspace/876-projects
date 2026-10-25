import { describe, expect, it } from 'vitest'
import { getPostDisplayTitle } from './post-display-title.js'
describe('post display title', () => {
  it('retains genuine legacy titles and ignores generated ones', () => {
    expect(getPostDisplayTitle({ title: 'Legacy', body: 'Body' })).toBe(
      'Legacy'
    )
    expect(
      getPostDisplayTitle({
        title: 'Generated',
        titleGenerated: true,
        body: 'Body',
      })
    ).toBe('Body')
  })
  it('normalizes Markdown and readable mentions', () => {
    expect(
      getPostDisplayTitle({
        body: '# **Hello**\n@[Raheem](user:usr_1) and [PROJ-753](/issues/PROJ-753)',
      })
    ).toBe('Hello Raheem and PROJ-753')
  })
  it('clamps with an ellipsis and handles empty content', () => {
    expect(getPostDisplayTitle({ body: 'x'.repeat(100) })).toHaveLength(80)
    expect(getPostDisplayTitle({ body: 'x'.repeat(100) })).toMatch(/…$/)
    expect(getPostDisplayTitle({ body: '' })).toBe('Post')
  })
})

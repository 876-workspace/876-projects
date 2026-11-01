import { describe, expect, it } from 'vitest'
import { resolveRevisionContent } from './plans.content.js'
import { resolveCommentContent } from '../collaboration/comment-content.js'

const exhibit = (id: string, data: unknown) => ({
  id,
  type: 'exhibit',
  data: {
    exhibit: 'chart.pie',
    version: 1,
    data,
    projection: { title: 'forged', text: 'forged' },
  },
})
const doc = (blocks: unknown[]) => ({
  schema: '876.richdoc',
  version: 1,
  blocks,
})

describe('plan exhibit content', () => {
  it('validates all exhibits and returns their issues', () => {
    const result = resolveRevisionContent({
      contentFormat: 'richdoc',
      content: doc([
        exhibit('a', { segments: [] }),
        exhibit('b', { segments: [] }),
      ]),
    })
    expect(result.error).toMatchObject({
      details: {
        issues: expect.arrayContaining([
          expect.objectContaining({ blockId: 'a' }),
          expect.objectContaining({ blockId: 'b' }),
        ]),
      },
    })
  })
  it('replaces untrusted projections and rejects exhibits in comments', () => {
    const content = doc([
      exhibit('a', { segments: [{ label: 'A', value: 1 }] }),
    ])
    const result = resolveRevisionContent({ contentFormat: 'richdoc', content })
    expect(result.data).toMatchObject({
      format: 'richdoc',
      doc: { blocks: [{ data: { projection: { text: 'A: 1' } } }] },
    })
    expect(
      resolveCommentContent({ contentFormat: 'richdoc', content }).error
        ?.description
    ).toContain('Exhibits are only allowed in plans')
  })
})

import { describe, expect, it } from 'vitest'

import { validateRichDocComment } from './index.js'
import { richText, testBlock, testDoc, testId } from './test-helpers.js'

describe('richdoc comment profile', () => {

  it('reports disallowed blocks with ids', () => {
    const result = validateRichDocComment(
      testDoc([
        testBlock('paragraph', { content: richText('ok') }),
        testBlock(
          'table',
          {
            columns: [{ header: richText('A') }],
            rows: [],
          },
          'blk_table'
        ),
        testBlock(
          'interactive-html',
          { artifactId: 'art_1', artifactVersion: 1, title: 'T' },
          'blk_artifact'
        ),
      ])
    )
    if (result.success) throw new Error('Expected comment validation to fail.')
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'richdoc/comment-block-not-allowed',
      'richdoc/comment-block-not-allowed',
    ])
    expect(result.issues.map((issue) => issue.blockId)).toEqual([
      'blk_table',
      'blk_artifact',
    ])
  })

  it('rejects run links in comments', () => {
    const result = validateRichDocComment(
      testDoc([
        testBlock(
          'reference',
          {
            targetType: 'run',
            targetId: 'imprun_1',
            fallback: { title: 'R' },
          },
          'blk_runref'
        ),
      ])
    )
    if (result.success) throw new Error('Expected comment validation to fail.')
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'richdoc/comment-reference-not-allowed',
    ])
    expect(result.issues[0]?.blockId).toBe('blk_runref')
  })

  it('caps comments at 50 blocks', () => {
    const blocks = (count: number) =>
      Array.from({ length: count }, () =>
        testBlock('paragraph', { content: richText('x') }, testId())
      )
    expect(validateRichDocComment(testDoc(blocks(50))).success).toBe(true)
    const over = validateRichDocComment(testDoc(blocks(51)))
    if (over.success) throw new Error('Expected comment validation to fail.')
    expect(over.issues.map((issue) => issue.code)).toContain(
      'richdoc/limit-exceeded'
    )
  })

  it('returns document issues before profile issues', () => {
    const result = validateRichDocComment({
      schema: '876.richdoc',
      version: 2,
      blocks: [],
    })
    if (result.success) throw new Error('Expected comment validation to fail.')
    expect(result.issues[0]?.code).toBe('richdoc/unsupported-version')
  })
})

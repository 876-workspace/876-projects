import { describe, expect, it } from 'vitest'

import {
  RICHDOC_COMMENT_BLOCK_TYPES,
  isCommentRichDocBlockType,
  validateRichDocComment,
} from './index'
import {
  bulletItem,
  checklistItem,
  richText,
  testBlock,
  testDoc,
  testId,
} from './test-helpers'

describe('richdoc comment profile', () => {
  it('accepts the compact comment subset', () => {
    expect(RICHDOC_COMMENT_BLOCK_TYPES).toEqual([
      'paragraph',
      'bulleted-list',
      'numbered-list',
      'checklist',
      'quote',
      'code',
      'reference',
      'image',
      'attachment',
      'callout',
    ])
    const blocks = [
      testBlock('paragraph', { content: richText('Note') }),
      testBlock('bulleted-list', { items: [bulletItem('a')] }),
      testBlock('numbered-list', { items: [bulletItem('a')] }),
      testBlock('checklist', { items: [checklistItem('a', true)] }),
      testBlock('quote', { content: richText('q') }),
      testBlock('code', { source: 'x' }),
      testBlock('reference', {
        targetType: 'issue',
        targetId: 'iss_1',
        fallback: { title: 'T' },
      }),
      testBlock('reference', {
        targetType: 'phase',
        targetId: 'ms_1',
        fallback: { title: 'P' },
      }),
      testBlock('reference', {
        targetType: 'software-entity',
        targetId: 'swe_1',
        fallback: { title: 'S' },
      }),
      testBlock('image', {
        url: 'https://cdn.example/i.png',
        alt: 'alt',
      }),
      testBlock('attachment', {
        url: 'https://cdn.example/f.pdf',
        filename: 'f.pdf',
      }),
      testBlock('callout', {
        tone: 'info',
        content: richText('note'),
      }),
    ]
    for (const block of blocks) {
      expect(isCommentRichDocBlockType(block.type)).toBe(true)
    }
    expect(validateRichDocComment(testDoc(blocks)).success).toBe(true)
  })

  it.each([
    'heading',
    'table',
    'bookmark',
    'divider',
    'decision',
    'risk',
    'assumption',
    'acceptance-criteria',
    'verification-check',
    'dependency',
    'code-reference',
    'file-reference',
    'timeline',
    'architecture',
    'mermaid',
    'comparison',
    'before-after',
    'implementation-sequence',
    'api-sample',
    'ui-mockup',
    'change-summary',
    'interactive-html',
  ])('rejects %s in comments', (type) => {
    expect(isCommentRichDocBlockType(type)).toBe(false)
  })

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

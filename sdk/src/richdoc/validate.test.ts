import { describe, expect, it } from 'vitest'

import {
  RICHDOC_MAX_DOCUMENT_BYTES,
  RICHDOC_MAX_DOCUMENT_CHARS,
  RICHDOC_MAX_LIST_DEPTH,
  RichDocError,
  parseRichDoc,
  richDocSchema,
  validateRichDoc,
  type RichDocIssue,
} from './index.js'
import { richText, testBlock, testDoc, testId } from './test-helpers.js'

function issuesFor(input: unknown): RichDocIssue[] {
  const result = validateRichDoc(input)
  if (result.success) throw new Error('Expected validation to fail.')
  return result.issues
}

function nestedList(depth: number): Record<string, unknown> {
  let leaf: Record<string, unknown> = {
    id: testId('blk_item'),
    content: richText('leaf'),
    children: [],
  }
  for (let level = 1; level < depth; level += 1) {
    leaf = {
      id: testId('blk_item'),
      content: richText(`level ${level}`),
      children: [leaf],
    }
  }
  return leaf
}

describe('richdoc validation dispatch', () => {
  it('rejects extreme list nesting before recursive schema parsing', () => {
    expect(
      issuesFor({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_nested',
            type: 'bulleted-list',
            data: { items: [nestedList(10000)] },
          },
        ],
      })[0].code
    ).toBe('richdoc/nesting-too-deep')
  })

  it.each([[null], [undefined], ['richdoc'], [42], [[]]])(
    'rejects non-object input %s',
    (input) => {
      const issues = issuesFor(input)
      expect(issues[0]?.code).toBe('richdoc/invalid')
      expect(issues[0]?.path).toEqual([])
    }
  )

  it.each([
    { schema: '876.other', version: 1, blocks: [] },
    { version: 1, blocks: [] },
  ])('rejects unknown schemas explicitly', (input) => {
    const issues = issuesFor(input)
    expect(issues).toHaveLength(1)
    expect(issues[0]?.code).toBe('richdoc/unknown-schema')
    expect(issues[0]?.path).toEqual(['schema'])
  })

  it.each([0, 2, 99, '1', 1.5, null])(
    'rejects unsupported version %s without downgrading',
    (version) => {
      const issues = issuesFor({ schema: '876.richdoc', version, blocks: [] })
      expect(issues).toHaveLength(1)
      expect(issues[0]?.code).toBe('richdoc/unsupported-version')
      expect(issues[0]?.path).toEqual(['version'])
      expect(issues[0]?.message).toContain('supported versions: 1')
    }
  )

  it('rejects a missing version', () => {
    expect(issuesFor({ schema: '876.richdoc', blocks: [] })[0]?.code).toBe(
      'richdoc/unsupported-version'
    )
  })

  it.each([{ blocks: 'nope' }, {}])(
    'rejects a non-array blocks field',
    (extra) => {
      const issues = issuesFor({ schema: '876.richdoc', version: 1, ...extra })
      expect(issues[0]?.code).toBe('richdoc/invalid')
      expect(issues[0]?.path).toEqual(['blocks'])
    }
  )

  it('collects unknown block types with their ids', () => {
    const issues = issuesFor(
      testDoc([
        testBlock('paragraph', { content: richText('ok') }),
        { id: 'blk_future', type: 'poll', data: {} },
        { id: 'blk_typo', type: 'paragraf', data: {} },
      ])
    )
    expect(issues.map((issue) => issue.code)).toEqual([
      'richdoc/unknown-block-type',
      'richdoc/unknown-block-type',
    ])
    expect(issues[0]?.blockId).toBe('blk_future')
    expect(issues[1]?.blockId).toBe('blk_typo')
    expect(issues[0]?.path).toEqual(['blocks', 1, 'type'])
  })

  it('rejects non-object blocks and unknown fields', () => {
    expect(issuesFor(testDoc(['nope']))[0]).toMatchObject({
      code: 'richdoc/invalid',
      path: ['blocks', 0],
    })

    const extraField = testBlock('paragraph', {
      content: richText('x'),
      subtitle: 'nope',
    })
    const fieldIssues = issuesFor(testDoc([extraField]))
    expect(fieldIssues.map((issue) => issue.code)).toContain(
      'richdoc/unknown-field'
    )
    expect(fieldIssues[0]?.blockId).toBe(extraField.id as string)

    const extraTop = testBlock('divider', {})
    extraTop.draft = true
    expect(issuesFor(testDoc([extraTop])).map((issue) => issue.code)).toContain(
      'richdoc/unknown-field'
    )
  })

  it('attaches the block id to nested issues', () => {
    const issues = issuesFor(
      testDoc([
        testBlock('bookmark', { url: 'javascript:alert(1)' }, 'blk_link'),
      ])
    )
    expect(issues[0]).toMatchObject({
      code: 'richdoc/unsafe-url',
      blockId: 'blk_link',
    })
  })
})

describe('richdoc duplicate ids', () => {
  it('rejects a block id reused by a nested item', () => {
    const issues = issuesFor(
      testDoc([
        testBlock('paragraph', { content: richText('a') }, 'blk_shared'),
        testBlock(
          'bulleted-list',
          {
            items: [
              {
                id: 'blk_shared',
                content: richText('one'),
                children: [],
              },
            ],
          },
          testId()
        ),
      ])
    )
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code: 'richdoc/duplicate-id',
      blockId: 'blk_shared',
    })
    expect(issues[0]?.path).toEqual(['blocks', 1, 'data', 'items', 0, 'id'])
  })

  it('rejects duplicates between nested items', () => {
    const issues = issuesFor(
      testDoc([
        testBlock(
          'acceptance-criteria',
          {
            items: [
              { id: 'blk_twice', content: richText('a'), status: 'pending' },
              { id: 'blk_twice', content: richText('b'), status: 'passed' },
            ],
          },
          testId()
        ),
      ])
    )
    expect(issues.map((issue) => issue.code)).toEqual(['richdoc/duplicate-id'])
  })
})

describe('richdoc bounds', () => {
  it('caps blocks at 1000', () => {
    const makeBlocks = (count: number) =>
      Array.from({ length: count }, () => testBlock('divider', {}, testId()))
    expect(validateRichDoc(testDoc(makeBlocks(1000))).success).toBe(true)
    expect(
      issuesFor(testDoc(makeBlocks(1001))).map((issue) => issue.code)
    ).toContain('richdoc/limit-exceeded')
  })

  it(`allows nesting depth ${RICHDOC_MAX_LIST_DEPTH} and rejects deeper lists`, () => {
    expect(
      validateRichDoc(
        testDoc([
          testBlock(
            'bulleted-list',
            { items: [nestedList(RICHDOC_MAX_LIST_DEPTH)] },
            testId()
          ),
        ])
      ).success
    ).toBe(true)
    const issues = issuesFor(
      testDoc([
        testBlock(
          'bulleted-list',
          { items: [nestedList(RICHDOC_MAX_LIST_DEPTH + 1)] },
          testId()
        ),
      ])
    )
    expect(issues.map((issue) => issue.code)).toContain(
      'richdoc/nesting-too-deep'
    )
  })

  it('caps total items per list at 1000', () => {
    const items = Array.from({ length: 1000 }, (_, index) => ({
      id: testId('blk_item'),
      content: richText(`item ${index}`),
      children: [],
    }))
    expect(
      validateRichDoc(
        testDoc([testBlock('bulleted-list', { items }, testId())])
      ).success
    ).toBe(true)
    items.push({
      id: testId('blk_item'),
      content: richText('one too many'),
      children: [],
    })
    expect(
      issuesFor(testDoc([testBlock('bulleted-list', { items }, testId())])).map(
        (issue) => issue.code
      )
    ).toContain('richdoc/limit-exceeded')
  })

  it('caps single text runs at 20000 chars', () => {
    const ok = validateRichDoc(
      testDoc([
        testBlock('paragraph', { content: richText('x'.repeat(20000)) }),
      ])
    )
    expect(ok.success).toBe(true)
    expect(
      issuesFor(
        testDoc([
          testBlock('paragraph', { content: richText('x'.repeat(20001)) }),
        ])
      ).map((issue) => issue.code)
    ).toContain('richdoc/limit-exceeded')
  })

  it('caps the document at 200000 serialized chars', () => {
    expect(RICHDOC_MAX_DOCUMENT_CHARS).toBe(200000)
    const heavy = () =>
      testBlock('paragraph', { content: richText('x'.repeat(19000)) })
    const blocks = Array.from({ length: 11 }, heavy)
    const over = JSON.stringify(testDoc(blocks)).length
    expect(over).toBeGreaterThan(RICHDOC_MAX_DOCUMENT_CHARS)
    expect(issuesFor(testDoc(blocks)).map((issue) => issue.code)).toContain(
      'richdoc/limit-exceeded'
    )
  })

  it('caps the document at 524288 bytes independently of chars', () => {
    expect(RICHDOC_MAX_DOCUMENT_BYTES).toBe(524288)
    // € is 3 bytes in UTF-8: 180k chars stay under the char bound while
    // the encoding stays over the byte bound.
    const blocks = Array.from({ length: 10 }, () =>
      testBlock('paragraph', { content: richText('€'.repeat(18000)) })
    )
    const serialized = JSON.stringify(testDoc(blocks))
    expect(serialized.length).toBeLessThan(RICHDOC_MAX_DOCUMENT_CHARS)
    expect(new TextEncoder().encode(serialized).length).toBeGreaterThan(
      RICHDOC_MAX_DOCUMENT_BYTES
    )
    expect(issuesFor(testDoc(blocks)).map((issue) => issue.code)).toContain(
      'richdoc/limit-exceeded'
    )
  })
})

describe('richdoc parse entry points', () => {
  it('parses valid input and throws typed errors', () => {
    const doc = parseRichDoc(
      testDoc([testBlock('paragraph', { content: richText('ok') })])
    )
    expect(doc.version).toBe(1)
    expect(doc.blocks).toHaveLength(1)

    try {
      parseRichDoc(testDoc([testBlock('nope', {}, 'blk_bad')]))
      expect.unreachable('Expected parseRichDoc to throw.')
    } catch (error) {
      expect(error).toBeInstanceOf(RichDocError)
      expect((error as RichDocError).issues[0]?.code).toBe(
        'richdoc/unknown-block-type'
      )
    }
  })

  it('keeps structural enforcement in the raw schema', () => {
    expect(
      richDocSchema.safeParse({ schema: '876.richdoc', version: 2, blocks: [] })
        .success
    ).toBe(false)
    expect(
      richDocSchema.safeParse(
        testDoc([testBlock('paragraph', { content: richText('ok') })])
      ).success
    ).toBe(true)
  })
})

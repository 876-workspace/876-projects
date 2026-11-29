import { describe, expect, it } from 'vitest'

import {
  collectRichDocIds,
  createRichDocBlockId,
  findDuplicateRichDocIds,
  isRichDocBlockId,
  measureRichDocListItems,
  parseRichDoc,
  regenerateRichDocIds,
} from './index.js'
import {
  checklistItem,
  richText,
  testBlock,
  testDoc,
  testId,
} from './test-helpers.js'

describe('richdoc ids', () => {
  it('mints unique blk_ ids', () => {
    const ids = new Set(Array.from({ length: 100 }, createRichDocBlockId))
    expect(ids.size).toBe(100)
    for (const id of ids) expect(id).toMatch(/^blk_[0-9a-f]{32}$/)
  })

  it('mints time-ordered UUIDv7 block ids', () => {
    const ids = Array.from({ length: 1_000 }, createRichDocBlockId)
    for (const id of ids) expect(id[4 + 12]).toBe('7')
    for (let i = 1; i < ids.length; i++) expect(ids[i]! > ids[i - 1]!).toBe(true)
  })

  it.each(['a', 'blk_1', 'A1-_x', 'x'.repeat(128)])(
    'accepts %s as an id',
    (id) => {
      expect(isRichDocBlockId(id)).toBe(true)
    }
  )

  it.each([
    '',
    '   ',
    '-leading-hyphen',
    '_leading_underscore',
    'has space',
    'has/slash',
    'has:colon',
    'x'.repeat(129),
    null,
    42,
  ])('rejects %s as an id', (id) => {
    expect(isRichDocBlockId(id)).toBe(false)
  })

  it('collects block and nested ids with paths', () => {
    const itemId = testId('blk_item')
    const doc = parseRichDoc(
      testDoc([
        testBlock('paragraph', { content: richText('a') }, 'blk_a'),
        testBlock(
          'bulleted-list',
          {
            items: [
              {
                id: itemId,
                content: richText('one'),
                children: [
                  {
                    id: 'blk_nested',
                    content: richText('two'),
                    children: [],
                  },
                ],
              },
            ],
          },
          'blk_b'
        ),
      ])
    )
    expect(collectRichDocIds(doc)).toEqual([
      { id: 'blk_a', path: ['blocks', 0, 'id'] },
      { id: 'blk_b', path: ['blocks', 1, 'id'] },
      { id: itemId, path: ['blocks', 1, 'data', 'items', 0, 'id'] },
      {
        id: 'blk_nested',
        path: ['blocks', 1, 'data', 'items', 0, 'children', 0, 'id'],
      },
    ])
    expect(findDuplicateRichDocIds(doc)).toEqual([])
  })

  it('finds duplicates across blocks and nested items', () => {
    const doc = parseRichDoc(
      testDoc([
        testBlock('paragraph', { content: richText('a') }, 'blk_dup'),
        testBlock('divider', {}, testId()),
      ])
    )
    const tampered = structuredClone(doc)
    tampered.blocks[1]!.id = 'blk_dup'
    expect(findDuplicateRichDocIds(tampered)).toEqual([
      {
        id: 'blk_dup',
        paths: [
          ['blocks', 0, 'id'],
          ['blocks', 1, 'id'],
        ],
      },
    ])
  })

  it('measures list depth and counts', () => {
    expect(measureRichDocListItems([])).toEqual({ depth: 0, count: 0 })
    expect(
      measureRichDocListItems([
        { id: 'a', children: [] },
        { id: 'b', children: [{ id: 'c', children: [] }] },
      ])
    ).toEqual({ depth: 2, count: 3 })
  })

  it('regenerates every id without touching content', () => {
    const before = parseRichDoc(
      testDoc([
        testBlock('paragraph', { content: richText('keep') }, 'blk_keep'),
        testBlock(
          'checklist',
          { items: [checklistItem('task', true)] },
          'blk_list'
        ),
        testBlock(
          'acceptance-criteria',
          {
            items: [
              {
                id: 'blk_criterion',
                content: richText('fast'),
                status: 'pending',
              },
            ],
          },
          'blk_criteria'
        ),
      ])
    )
    const snapshot = JSON.stringify(before)
    const after = regenerateRichDocIds(before)

    expect(JSON.stringify(before)).toBe(snapshot)
    expect(after).not.toBe(before)
    const beforeIds = collectRichDocIds(before).map((entry) => entry.id)
    const afterIds = collectRichDocIds(after).map((entry) => entry.id)
    expect(afterIds).toHaveLength(beforeIds.length)
    expect(new Set(afterIds).size).toBe(afterIds.length)
    for (const id of afterIds) expect(beforeIds).not.toContain(id)

    const stripIds = (value: unknown): unknown =>
      JSON.parse(
        JSON.stringify(value, (key, entry) =>
          key === 'id' ? undefined : entry
        )
      )
    expect(stripIds(after)).toEqual(stripIds(before))
    expect(after.blocks[0]?.type).toBe('paragraph')
  })
})

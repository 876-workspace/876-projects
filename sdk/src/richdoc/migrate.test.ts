import { describe, expect, it } from 'vitest'

import {
  RICHDOC_MIGRATIONS,
  RichDocError,
  getRichDocVersion,
  migrateRichDoc,
} from './index.js'
import { richText, testBlock, testDoc, testId } from './test-helpers.js'

function deepFreeze(value: unknown): void {
  if (typeof value !== 'object' || value === null) return
  Object.freeze(value)
  for (const entry of Object.values(value)) deepFreeze(entry)
}

describe('richdoc migration', () => {
  it('passes v1 snapshots through deterministically with ids intact', () => {
    const input = testDoc([
      testBlock('paragraph', { content: richText('stable') }, 'blk_stable'),
      testBlock(
        'checklist',
        {
          items: [
            {
              id: 'blk_task',
              content: richText('task'),
              checked: true,
              children: [],
            },
          ],
        },
        testId()
      ),
    ])
    const first = migrateRichDoc(input)
    const second = migrateRichDoc(input)

    expect(first).toEqual(input)
    expect(first).not.toBe(input)
    expect(second).toEqual(first)
    expect(JSON.stringify(second)).toBe(JSON.stringify(first))
    expect(first.blocks[0]?.id).toBe('blk_stable')
    expect(first.version).toBe(1)
  })

  it('leaves historical snapshots immutable', () => {
    const input = testDoc([
      testBlock('heading', { level: 1, content: richText('frozen') }),
    ])
    deepFreeze(input)
    const snapshot = JSON.stringify(input)
    const migrated = migrateRichDoc(input)
    expect(JSON.stringify(input)).toBe(snapshot)
    expect(migrated).toEqual(input)
    expect(migrated).not.toBe(input)
  })

  it.each([
    [
      { schema: '876.richdoc', version: 2, blocks: [] },
      'richdoc/unsupported-version',
    ],
    [
      { schema: '876.richdoc', version: 0, blocks: [] },
      'richdoc/unsupported-version',
    ],
    [{ schema: '876.richdoc', blocks: [] }, 'richdoc/unsupported-version'],
    [{ schema: '876.other', version: 1, blocks: [] }, 'richdoc/unknown-schema'],
    [null, 'richdoc/unknown-schema'],
  ])('fails visibly for %s', (input, code) => {
    try {
      migrateRichDoc(input)
      expect.unreachable('Expected migrateRichDoc to throw.')
    } catch (error) {
      expect(error).toBeInstanceOf(RichDocError)
      expect((error as RichDocError).issues[0]?.code).toBe(code)
    }
  })

  it('rejects invalid v1 payloads instead of migrating them', () => {
    try {
      migrateRichDoc(testDoc([testBlock('poll', {}, testId())]))
      expect.unreachable('Expected migrateRichDoc to throw.')
    } catch (error) {
      expect((error as RichDocError).issues[0]?.code).toBe(
        'richdoc/unknown-block-type'
      )
    }
  })

  it('exposes the version reader and an empty v1-only registry', () => {
    expect(getRichDocVersion({ schema: '876.richdoc', version: 1 })).toBe(1)
    expect(getRichDocVersion({ version: 2 })).toBe(2)
    expect(getRichDocVersion({ version: '1' })).toBe(null)
    expect(getRichDocVersion({ version: 1.5 })).toBe(null)
    expect(getRichDocVersion({})).toBe(null)
    expect(getRichDocVersion(null)).toBe(null)
    expect(RICHDOC_MIGRATIONS).toEqual({})
  })
})

import { createSequentialId } from '@876/projects/richdoc'
import { describe, expect, it } from 'vitest'

import { collectTiptapIds, regenerateTiptapIds } from './ids.js'

describe('tiptap id utilities', () => {
  it('regenerates every richdocId exactly once', () => {
    const tree = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { richdocId: 'blk_a' },
          content: [{ type: 'text', text: 'hi' }],
        },
        {
          type: 'bulletList',
          attrs: { richdocId: 'blk_b' },
          content: [
            {
              type: 'listItem',
              attrs: { richdocId: 'blk_b1' },
              content: [{ type: 'paragraph', attrs: { richdocId: null } }],
            },
          ],
        },
      ],
    }
    const next = regenerateTiptapIds(tree, createSequentialId('fresh'))
    const ids = collectTiptapIds(next)
    expect(ids).toHaveLength(3)
    expect(new Set(ids).size).toBe(3)
    expect(ids.every((id) => id.startsWith('fresh'))).toBe(true)
  })

  it('leaves trees without ids untouched', () => {
    const tree = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }],
    }
    expect(collectTiptapIds(regenerateTiptapIds(tree))).toEqual([])
  })
})

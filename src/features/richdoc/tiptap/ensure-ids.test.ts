// @vitest-environment jsdom
import { findDuplicateRichDocIds } from '@876/projects/richdoc'
import { Editor } from '@tiptap/core'
import { Document } from '@tiptap/extension-document'
import { Paragraph } from '@tiptap/extension-paragraph'
import { Text } from '@tiptap/extension-text'
import { afterEach, describe, expect, it } from 'vitest'

import { tiptapToRichDoc } from './convert.js'
import { RichdocEnsureIds } from './ensure-ids.js'
import { RichdocIds } from './nodes.js'

let editor: Editor | null = null

afterEach(() => {
  editor?.destroy()
  editor = null
})

function mount() {
  editor = new Editor({
    extensions: [Document, Text, Paragraph, RichdocIds, RichdocEnsureIds],
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { richdocId: 'blk_keep' },
          content: [{ type: 'text', text: 'kept' }],
        },
      ],
    } as never,
  })
  return editor
}

describe('RichdocEnsureIds', () => {
  it('fills missing ids on entry while keeping existing ones stable', () => {
    const mounted = mount()
    mounted.chain().insertContent({ type: 'paragraph' }).run()
    const json = mounted.getJSON()
    const ids = (json.content ?? []).map(
      (node) => (node.attrs as { richdocId?: unknown } | undefined)?.richdocId
    )
    expect(ids).toHaveLength(2)
    expect(ids).toContain('blk_keep')
    const fresh = ids.find((id) => id !== 'blk_keep')
    expect(typeof fresh).toBe('string')
    expect(String(fresh)).toMatch(/^blk_/)
    const doc = tiptapToRichDoc(mounted.getJSON())
    expect(findDuplicateRichDocIds(doc)).toHaveLength(0)
  })

  it('rewrites duplicate ids introduced by paste', () => {
    const mounted = mount()
    mounted
      .chain()
      .insertContent({
        type: 'paragraph',
        attrs: { richdocId: 'blk_keep' },
        content: [{ type: 'text', text: 'pasted copy' }],
      })
      .run()
    const doc = tiptapToRichDoc(mounted.getJSON())
    expect(doc.blocks).toHaveLength(2)
    expect(doc.blocks.map((block) => block.id)).toContain('blk_keep')
    expect(findDuplicateRichDocIds(doc)).toHaveLength(0)
    for (const block of doc.blocks) {
      expect(block.id).toMatch(/^blk_/)
    }
  })
})

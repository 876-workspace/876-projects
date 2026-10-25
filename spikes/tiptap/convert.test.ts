import { describe, expect, it } from 'vitest'
import {
  createRichDocSpikeDoc,
  createSequentialId,
  importMarkdown,
  RICHDOC_SPIKE_MARKDOWN,
  validateRichDoc,
} from '@876/projects/richdoc'

import {
  richDocToTiptap,
  SpikeConversionError,
  tiptapToRichDoc,
} from './convert.js'

function stripIds(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (key, entry) => (key === 'id' ? undefined : entry))
  )
}

describe('tiptap spike conversion', () => {
  it('maps inline nodes to the rich text model', () => {
    const back = tiptapToRichDoc({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { richdocId: 'blk_p' },
          content: [
            { type: 'text', text: 'Hi ' },
            { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' ' },
            { type: 'text', text: 'it', marks: [{ type: 'italic' }] },
            { type: 'text', text: ' ' },
            { type: 'text', text: 'st', marks: [{ type: 'strike' }] },
            { type: 'text', text: ' ' },
            { type: 'text', text: 'c', marks: [{ type: 'code' }] },
            { type: 'text', text: ' ' },
            {
              type: 'text',
              text: 'l',
              marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
            },
            { type: 'text', text: ' ' },
            {
              type: 'spikeMention',
              attrs: { userId: 'user_1', label: 'Ada' },
            },
            { type: 'text', text: ' tail' },
          ],
        },
      ],
    })
    expect(back.blocks?.[0]).toEqual({
      id: 'blk_p',
      type: 'paragraph',
      data: {
        content: [
          { type: 'text', text: 'Hi ' },
          { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
          { type: 'text', text: ' ' },
          { type: 'text', text: 'it', marks: [{ type: 'italic' }] },
          { type: 'text', text: ' ' },
          { type: 'text', text: 'st', marks: [{ type: 'strike' }] },
          { type: 'text', text: ' ' },
          { type: 'text', text: 'c', marks: [{ type: 'code' }] },
          { type: 'text', text: ' ' },
          {
            type: 'text',
            text: 'l',
            marks: [{ type: 'link', href: 'https://example.com' }],
          },
          { type: 'text', text: ' ' },
          { type: 'mention', userId: 'user_1', label: 'Ada' },
          { type: 'text', text: ' tail' },
        ],
      },
    })
  })

  it('drops unsafe link targets but keeps the text', () => {
    const back = tiptapToRichDoc({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { richdocId: 'blk_p' },
          content: [
            {
              type: 'text',
              text: 'x',
              marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
            },
          ],
        },
      ],
    })
    expect(back.blocks?.[0]).toEqual({
      id: 'blk_p',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'x' }] },
    })
  })

  it('round-trips the spike subset with stable ids', () => {
    const doc = createRichDocSpikeDoc(createSequentialId('blk_spike'))
    const native = richDocToTiptap(doc)
    // Numbered start has no stock ordered-list representation; documented drop.
    expect(native.content?.map((node) => node.type)).toContain('orderedList')
    const back = tiptapToRichDoc(
      JSON.parse(JSON.stringify(native)),
      createSequentialId('blk_back')
    )
    const result = validateRichDoc(JSON.parse(JSON.stringify(back)))
    expect(result.success).toBe(true)
    expect(back.blocks?.map((block) => block.id)).toEqual(
      doc.blocks.map((block) => block.id)
    )
    const expected = stripIds(doc) as {
      blocks: Record<string, unknown>[]
    }
    const actual = stripIds(back) as { blocks: Record<string, unknown>[] }
    // Numbered start drops; everything else survives structurally.
    for (const block of expected.blocks) {
      if (block.type === 'numbered-list') {
        delete (block.data as Record<string, unknown>).start
      }
    }
    expect(actual).toEqual(expected)
  })

  it('imports markdown fixture content through native data', () => {
    const { doc, losses } = importMarkdown(RICHDOC_SPIKE_MARKDOWN, {
      createId: createSequentialId('blk_md'),
    })
    expect(losses).toEqual([])
    const native = richDocToTiptap(doc)
    expect(native.content?.length).toBe(doc.blocks.length)
    const back = tiptapToRichDoc(native)
    expect(validateRichDoc(JSON.parse(JSON.stringify(back))).success).toBe(true)
  })

  it('maps lists, tables, media and references', () => {
    const back = tiptapToRichDoc(
      {
        type: 'doc',
        content: [
          {
            type: 'taskList',
            attrs: { richdocId: 'blk_list' },
            content: [
              {
                type: 'taskItem',
                attrs: { checked: true, richdocId: null },
                content: [
                  {
                    type: 'paragraph',
                    attrs: { richdocId: null },
                    content: [{ type: 'text', text: 'a' }],
                  },
                  {
                    type: 'taskList',
                    attrs: { richdocId: null },
                    content: [
                      {
                        type: 'taskItem',
                        attrs: { checked: false, richdocId: null },
                        content: [
                          {
                            type: 'paragraph',
                            attrs: { richdocId: null },
                            content: [{ type: 'text', text: 'b' }],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            type: 'table',
            attrs: { richdocId: 'blk_table', caption: 'Cap' },
            content: [
              {
                type: 'tableRow',
                attrs: { richdocId: null },
                content: [
                  {
                    type: 'tableHeader',
                    attrs: { align: 'left', richdocId: null },
                    content: [
                      {
                        type: 'paragraph',
                        attrs: { richdocId: null },
                        content: [{ type: 'text', text: 'H1' }],
                      },
                    ],
                  },
                  {
                    type: 'tableHeader',
                    attrs: { align: 'right', richdocId: null },
                    content: [
                      {
                        type: 'paragraph',
                        attrs: { richdocId: null },
                        content: [{ type: 'text', text: 'H2' }],
                      },
                    ],
                  },
                ],
              },
              {
                type: 'tableRow',
                attrs: { richdocId: null },
                content: [
                  {
                    type: 'tableCell',
                    attrs: { align: 'left', richdocId: null },
                    content: [
                      {
                        type: 'paragraph',
                        attrs: { richdocId: null },
                        content: [{ type: 'text', text: 'a' }],
                      },
                    ],
                  },
                  {
                    type: 'tableCell',
                    attrs: { align: 'right', richdocId: null },
                    content: [
                      {
                        type: 'paragraph',
                        attrs: { richdocId: null },
                        content: [{ type: 'text', text: 'b' }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            type: 'spikeReference',
            attrs: {
              richdocId: 'blk_ref',
              targetType: 'phase',
              targetId: 'ms_1',
              title: 'T',
              summary: 'S',
            },
          },
        ],
      },
      createSequentialId('blk_x')
    )
    expect(back.blocks?.map((block) => block.type)).toEqual([
      'checklist',
      'table',
      'reference',
    ])
    expect(validateRichDoc(JSON.parse(JSON.stringify(back))).success).toBe(true)
  })

  it('round-trips a software-entity reference', () => {
    const doc = {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_swe',
          type: 'reference',
          data: {
            targetType: 'software-entity',
            targetId: 'swe_7',
            fallback: { title: 'Auth service', summary: 'Owns sessions.' },
          },
        },
      ],
    } as const
    const back = tiptapToRichDoc(richDocToTiptap(doc as never))
    expect(validateRichDoc(JSON.parse(JSON.stringify(back))).success).toBe(true)
    expect(back.blocks?.[0]).toEqual(doc.blocks[0])
  })

  it('round-trips the spike doc within the small budget', () => {
    const doc = createRichDocSpikeDoc(createSequentialId('blk_perf'))
    const start = performance.now()
    const back = tiptapToRichDoc(richDocToTiptap(doc))
    const elapsed = performance.now() - start
    expect(back.blocks).toHaveLength(doc.blocks.length)
    expect(elapsed).toBeLessThan(50)
  })

  it('fails visibly on unknown native node types', () => {
    expect(() =>
      tiptapToRichDoc({
        type: 'doc',
        content: [{ type: 'poll', attrs: { richdocId: 'blk_x' } }],
      })
    ).toThrow(SpikeConversionError)
    expect(() =>
      richDocToTiptap({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_x',
            type: 'decision',
            data: {
              title: [],
              status: 'accepted',
              content: [],
            },
          },
        ],
      })
    ).toThrow(SpikeConversionError)
  })
})

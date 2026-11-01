import {
  createRichDocFullDoc,
  createRichDocSpikeDoc,
  createSequentialId,
  importMarkdown,
  RICHDOC_SPIKE_MARKDOWN,
  validateRichDoc,
} from '@876/projects/richdoc'
import { describe, expect, it } from 'vitest'

import {
  richDocToTiptap,
  RichdocConversionError,
  tiptapToRichDoc,
} from './convert.js'

function stripIds(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (key, entry) => (key === 'id' ? undefined : entry))
  )
}

describe('richdoc tiptap conversion', () => {
  it('preserves exhibit data byte for byte when editing around it', () => {
    const data = {
      exhibit: 'chart.bar',
      version: 1,
      data: {
        series: [{ id: 'x', name: 'X', values: [4] }],
        categories: ['A'],
      },
      caption: 'Example',
    }
    const doc = {
      schema: '876.richdoc' as const,
      version: 1 as const,
      blocks: [{ id: 'blk_exhibit', type: 'exhibit' as const, data }],
    }
    const native = richDocToTiptap(doc)
    native.content?.push({
      type: 'paragraph',
      content: [{ type: 'text', text: 'Edited' }],
    })
    expect(JSON.stringify(tiptapToRichDoc(native).blocks[0].data)).toBe(
      JSON.stringify(data)
    )
  })
  it('rejects unsupported nested lists in quotes rather than discarding them', () => {
    expect(() =>
      tiptapToRichDoc({
        type: 'doc',
        content: [
          {
            type: 'blockquote',
            content: [{ type: 'bulletList', content: [] }],
          },
        ],
      })
    ).toThrow(RichdocConversionError)
  })
  it('retains canonical alignment/collapse attrs through native conversion', () => {
    const doc = createRichDocSpikeDoc(createSequentialId('blk_attrs'))
    doc.blocks[0].attrs = { alignment: 'right', collapsed: true }
    expect(tiptapToRichDoc(richDocToTiptap(doc))).toEqual(doc)
  })

  it('restores stored newline text as editable hard breaks', () => {
    const doc = {
      schema: '876.richdoc' as const,
      version: 1 as const,
      blocks: [
        {
          id: 'blk_multiline',
          type: 'paragraph' as const,
          data: {
            content: [{ type: 'text' as const, text: 'First\n\nSecond' }],
          },
        },
      ],
    }
    const native = richDocToTiptap(doc)
    expect(
      native.content?.[0].content?.filter((node) => node.type === 'hardBreak')
    ).toHaveLength(2)
    expect(tiptapToRichDoc(native)).toEqual(doc)
  })

  it('preserves Shift+Enter line breaks in paragraph text', () => {
    const back = tiptapToRichDoc({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { richdocId: 'blk_break' },
          content: [
            { type: 'text', text: 'First' },
            { type: 'hardBreak' },
            { type: 'text', text: 'Second' },
          ],
        },
      ],
    })
    expect(back.blocks[0]).toEqual({
      id: 'blk_break',
      type: 'paragraph',
      data: {
        content: [{ type: 'text', text: 'First\nSecond' }],
      },
    })
  })

  it('preserves every paragraph inside a quote, list item and table cell', () => {
    const paragraphs = ['First', 'Second'].map((text) => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    }))
    const back = tiptapToRichDoc({
      type: 'doc',
      content: [
        {
          type: 'blockquote',
          attrs: { richdocId: 'blk_quote' },
          content: paragraphs,
        },
        {
          type: 'bulletList',
          attrs: { richdocId: 'blk_list' },
          content: [
            {
              type: 'listItem',
              attrs: { richdocId: 'blk_item' },
              content: paragraphs,
            },
          ],
        },
        {
          type: 'table',
          attrs: { richdocId: 'blk_table' },
          content: [
            {
              type: 'tableRow',
              content: [{ type: 'tableCell', content: paragraphs }],
            },
          ],
        },
      ],
    })
    expect(back.blocks[0].data).toEqual({
      content: [{ type: 'text', text: 'First\nSecond' }],
    })
    expect(back.blocks[1].data).toEqual({
      items: [
        {
          id: 'blk_item',
          content: [{ type: 'text', text: 'First\nSecond' }],
          children: [],
        },
      ],
    })
    expect(back.blocks[2].data).toEqual({
      columns: [{ header: [] }],
      rows: [{ cells: [[{ type: 'text', text: 'First\nSecond' }]] }],
    })
  })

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
              type: 'richdocMention',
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

  it('round-trips the full inventory losslessly with stable ids', () => {
    const doc = createRichDocFullDoc(createSequentialId('blk_full'))
    const native = richDocToTiptap(doc)
    const back = tiptapToRichDoc(
      JSON.parse(JSON.stringify(native)),
      createSequentialId('blk_back')
    )
    const result = validateRichDoc(JSON.parse(JSON.stringify(back)))
    expect(result.success).toBe(true)
    expect(back.blocks?.map((block) => block.id)).toEqual(
      doc.blocks.map((block) => block.id)
    )
    expect(stripIds(back)).toEqual(stripIds(doc))
  })

  it('preserves list start, image dimensions and rich titles', () => {
    const doc = createRichDocFullDoc(createSequentialId('blk_meta'))
    const native = richDocToTiptap(doc)
    const ordered = native.content?.find((node) => node.type === 'orderedList')
    expect(ordered?.attrs?.start).toBe(4)
    const image = native.content?.find((node) => node.type === 'image')
    expect(image?.attrs?.width).toBe(800)
    expect(image?.attrs?.height).toBe(600)
    const callout = native.content?.find(
      (node) => node.type === 'richdocCallout'
    )
    expect(callout?.attrs?.title).toEqual([
      { type: 'text', text: 'Careful: ' },
      { type: 'text', text: 'hot', marks: [{ type: 'bold' }] },
    ])
    const back = tiptapToRichDoc(JSON.parse(JSON.stringify(native)))
    expect(
      back.blocks.find((block) => block.type === 'numbered-list')?.data
    ).toMatchObject({ start: 4 })
    expect(
      back.blocks.find((block) => block.type === 'image')?.data
    ).toMatchObject({ width: 800, height: 600 })
  })

  it('preserves mermaid titles and descriptions', () => {
    const doc = createRichDocFullDoc(createSequentialId('blk_mmd'))
    const back = tiptapToRichDoc(
      JSON.parse(JSON.stringify(richDocToTiptap(doc)))
    )
    expect(back.blocks.find((block) => block.type === 'mermaid')).toEqual(
      doc.blocks.find((block) => block.type === 'mermaid')
    )
  })

  it('round-trips editable scalar blocks', () => {
    const doc = createRichDocFullDoc(createSequentialId('blk_scalar'))
    const back = tiptapToRichDoc(
      JSON.parse(JSON.stringify(richDocToTiptap(doc)))
    )
    for (const type of [
      'attachment',
      'bookmark',
      'assumption',
      'code-reference',
      'file-reference',
    ] as const) {
      expect(back.blocks.find((block) => block.type === type)).toEqual(
        doc.blocks.find((block) => block.type === type)
      )
    }
  })

  it('round-trips structured blocks verbatim', () => {
    const doc = createRichDocFullDoc(createSequentialId('blk_struct'))
    const back = tiptapToRichDoc(
      JSON.parse(JSON.stringify(richDocToTiptap(doc)))
    )
    for (const type of [
      'decision',
      'risk',
      'acceptance-criteria',
      'verification',
      'timeline',
      'architecture',
      'comparison',
      'before-after',
      'implementation-sequence',
      'api-sample',
      'ui-mockup',
      'change-summary',
      'interactive-html',
    ] as const) {
      expect(back.blocks.find((block) => block.type === type)).toEqual(
        doc.blocks.find((block) => block.type === type)
      )
    }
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
            attrs: {
              richdocId: 'blk_table',
              caption: [{ type: 'text', text: 'Cap' }],
            },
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
            type: 'richdocReference',
            attrs: {
              richdocId: 'blk_ref',
              targetType: 'goal',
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

  it('fails visibly on unknown native nodes and block types', () => {
    expect(() =>
      tiptapToRichDoc({
        type: 'doc',
        content: [{ type: 'poll', attrs: { richdocId: 'blk_x' } }],
      })
    ).toThrow(RichdocConversionError)
    expect(() =>
      richDocToTiptap({
        schema: '876.richdoc',
        version: 1,
        blocks: [{ id: 'blk_x', type: 'poll', data: {} }],
      } as never)
    ).toThrow(RichdocConversionError)
    expect(() =>
      tiptapToRichDoc({
        type: 'doc',
        content: [
          {
            type: 'richdocStructured',
            attrs: { richdocId: 'blk_x', blockType: 'poll', data: {} },
          },
        ],
      })
    ).toThrow(RichdocConversionError)
  })
})

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  createRichDocSpikeDoc,
  createSequentialId,
  importMarkdown,
  RICHDOC_SPIKE_MARKDOWN,
  validateRichDoc,
} from '@876/projects/richdoc'

import {
  editorJsHtmlToRichText,
  editorJsToRichDoc,
  richDocToEditorJs,
  SpikeConversionError,
} from './convert.js'

function stripIds(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (key, entry) => (key === 'id' ? undefined : entry))
  )
}

describe('editorjs spike conversion', () => {
  it('maps inline html to the rich text model', () => {
    expect(
      editorJsHtmlToRichText(
        'Hi <b>bold</b> <i>it</i> <s>st</s> <code>c</code> <a href="https://example.com">l</a> <span class="spike-mention" data-user-id="user_1" data-label="Ada">@Ada</span> tail'
      )
    ).toEqual([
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
    ])
  })

  it('drops unsafe link targets but keeps the text', () => {
    expect(
      editorJsHtmlToRichText('<a href="javascript:alert(1)">x</a>')
    ).toEqual([{ type: 'text', text: 'x' }])
  })

  it('round-trips the spike subset with stable ids', () => {
    const doc = createRichDocSpikeDoc(createSequentialId('blk_spike'))
    const native = richDocToEditorJs(doc)
    // Numbered start has no stock list representation; documented drop.
    expect(native.blocks.map((block) => block.type)).toContain('list')
    const back = editorJsToRichDoc(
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
    const native = richDocToEditorJs(doc)
    expect(native.blocks.length).toBe(doc.blocks.length)
    const back = editorJsToRichDoc(native)
    expect(validateRichDoc(JSON.parse(JSON.stringify(back))).success).toBe(true)
  })

  it('maps lists, tables, media and references', () => {
    const back = editorJsToRichDoc(
      {
        blocks: [
          {
            id: 'blk_list',
            type: 'list',
            data: {
              style: 'checklist',
              items: [
                {
                  content: 'a',
                  meta: { checked: true },
                  items: [{ content: 'b', meta: {}, items: [] }],
                },
              ],
            },
          },
          {
            id: 'blk_table',
            type: 'table',
            data: {
              withHeadings: true,
              aligns: ['left', 'right'],
              caption: 'Cap',
              rows: [
                ['H1', 'H2'],
                ['a', 'b'],
              ],
            },
          },
          {
            id: 'blk_ref',
            type: 'reference',
            data: {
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
    const back = editorJsToRichDoc(richDocToEditorJs(doc as never))
    expect(validateRichDoc(JSON.parse(JSON.stringify(back))).success).toBe(true)
    expect(back.blocks?.[0]).toEqual(doc.blocks[0])
  })

  it('round-trips the spike doc within the small budget', () => {
    const doc = createRichDocSpikeDoc(createSequentialId('blk_perf'))
    const start = performance.now()
    const back = editorJsToRichDoc(richDocToEditorJs(doc))
    const elapsed = performance.now() - start
    expect(back.blocks).toHaveLength(doc.blocks.length)
    expect(elapsed).toBeLessThan(50)
  })

  it('fails visibly on unknown native block types', () => {
    expect(() =>
      editorJsToRichDoc({
        blocks: [{ id: 'blk_x', type: 'poll', data: {} }],
      })
    ).toThrow(SpikeConversionError)
    expect(() =>
      richDocToEditorJs({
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

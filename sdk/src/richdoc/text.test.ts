import { describe, expect, it } from 'vitest'

import {
  createRichDocSpikeDoc,
  createSequentialId,
  parseRichDoc,
  richDocToPlainText,
  type RichDoc,
} from './index.js'

function docOf(type: string, data: unknown, id = 'blk_1'): RichDoc {
  return parseRichDoc({
    schema: '876.richdoc',
    version: 1,
    blocks: [{ id, type, data }],
  })
}

describe('richdoc plain text', () => {
  it('renders prose, marks, links and mentions', () => {
    const text = richDocToPlainText(
      docOf('paragraph', {
        content: [
          { type: 'text', text: 'See ' },
          {
            type: 'text',
            text: 'docs',
            marks: [{ type: 'link', href: 'https://example.com/d' }],
          },
          { type: 'text', text: ' ' },
          { type: 'mention', userId: 'user_1', label: 'Ada' },
        ],
      })
    )
    expect(text).toBe('See docs (https://example.com/d) @Ada')
  })

  it('renders lists, tasks, code and tables', () => {
    const lists = richDocToPlainText(
      parseRichDoc({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_1',
            type: 'numbered-list',
            data: {
              items: [
                {
                  id: 'blk_2',
                  content: [{ type: 'text', text: 'one' }],
                  children: [
                    {
                      id: 'blk_3',
                      content: [{ type: 'text', text: 'nested' }],
                      children: [],
                    },
                  ],
                },
              ],
            },
          },
          {
            id: 'blk_4',
            type: 'checklist',
            data: {
              items: [
                {
                  id: 'blk_5',
                  content: [{ type: 'text', text: 'done' }],
                  checked: true,
                  children: [],
                },
              ],
            },
          },
        ],
      })
    )
    expect(lists).toBe('1. one\n  1. nested\n\n[x] done')

    const code = richDocToPlainText(
      docOf('code', { source: 'x = 1', filename: 'a.py' })
    )
    expect(code).toBe('File: a.py\nx = 1')

    const table = richDocToPlainText(
      docOf('table', {
        columns: [{ header: [{ type: 'text', text: 'A' }] }],
        rows: [{ cells: [[{ type: 'text', text: 'b' }]] }],
      })
    )
    expect(table).toBe('A\nb')
  })

  it('renders references, sources and visual fallbacks', () => {
    const reference = richDocToPlainText(
      docOf('reference', {
        targetType: 'issue',
        targetId: 'iss_1',
        fallback: { title: 'Bug', summary: 'Fix.' },
      })
    )
    expect(reference).toBe('Bug\nFix.')

    const source = richDocToPlainText(
      docOf('code-reference', {
        path: 'src/a.ts',
        symbol: 'f',
        fallback: { title: 'Factory', snippet: 'f()' },
      })
    )
    expect(source).toBe('src/a.ts (f)\nFactory\nf()')

    const timeline = richDocToPlainText(
      docOf('timeline', {
        entries: [
          { label: [{ type: 'text', text: 'Beta' }], status: 'active' },
        ],
      })
    )
    expect(timeline).toBe('Beta (active)')
  })

  it('excludes artifact internals from plain text', () => {
    const text = richDocToPlainText(
      docOf('interactive-html', {
        artifactId: 'art_secret',
        artifactVersion: 3,
        title: 'Demo',
        description: 'Try it.',
        previewUrl: 'https://example.com/p.png',
      })
    )
    expect(text).toBe('Interactive artifact: Demo\nTry it.')
    expect(text).not.toContain('art_secret')
    expect(text).not.toContain('https://')
  })

  it('renders the spike fixture deterministically', () => {
    const doc = parseRichDoc(
      createRichDocSpikeDoc(createSequentialId('blk_spike'))
    )
    const first = richDocToPlainText(doc)
    const second = richDocToPlainText(doc)
    expect(second).toBe(first)
    expect(first).toContain('Spike plan')
    expect(first).toContain('@Ada')
    expect(first).toContain('Login bug')
    expect(first).toContain('graph TD; A-->B')
  })

  it('renders empty documents to empty strings', () => {
    expect(
      richDocToPlainText({ schema: '876.richdoc', version: 1, blocks: [] })
    ).toBe('')
  })
})

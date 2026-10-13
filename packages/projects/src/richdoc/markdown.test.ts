import { describe, expect, it } from 'vitest'

import {
  createSequentialId,
  exportMarkdown,
  importMarkdown,
  parseRichDoc,
  validateRichDoc,
  type RichDoc,
} from './index'

function stripIds(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (key, entry) => (key === 'id' ? undefined : entry))
  )
}

function firstBlock(markdown: string): Record<string, unknown> {
  const { doc, losses } = importMarkdown(markdown, {
    createId: createSequentialId(),
  })
  expect(losses).toEqual([])
  expect(doc.blocks).toHaveLength(1)
  return stripIds(doc.blocks[0]) as Record<string, unknown>
}

describe('markdown import', () => {
  it('imports headings and demotes h4+ with a loss', () => {
    expect(firstBlock('# One')).toMatchObject({
      type: 'heading',
      data: { level: 1 },
    })
    expect(firstBlock('### Three')).toMatchObject({
      type: 'heading',
      data: { level: 3 },
    })
    const { doc, losses } = importMarkdown('##### Five')
    expect(doc.blocks[0]?.type).toBe('heading')
    expect((doc.blocks[0]?.data as { level: number }).level).toBe(3)
    expect(losses.map((loss) => loss.code)).toEqual(['markdown/degraded'])
  })

  it('imports setext headings and dividers distinctly', () => {
    const setext = importMarkdown('Title\n=====\n\nOther\n---\n')
    expect(setext.doc.blocks.map((block) => block.type)).toEqual([
      'heading',
      'heading',
    ])
    expect((setext.doc.blocks[0]?.data as { level: number }).level).toBe(1)
    expect((setext.doc.blocks[1]?.data as { level: number }).level).toBe(2)
    const divider = importMarkdown('Text.\n\n---\n')
    expect(divider.doc.blocks.map((block) => block.type)).toEqual([
      'paragraph',
      'divider',
    ])
  })

  it('imports inline marks, links, mentions and escapes', () => {
    const block = firstBlock(
      'A **bold** *italic* ~~strike~~ `code` [link](https://example.com/a) @[Ada](user:user_1) and \\*literal\\*.'
    )
    expect(block).toMatchObject({ type: 'paragraph' })
    const content = (block.data as { content: unknown[] }).content
    expect(content).toHaveLength(13)
    expect(content[1]).toEqual({
      type: 'text',
      text: 'bold',
      marks: [{ type: 'bold' }],
    })
    expect(content[9]).toEqual({
      type: 'text',
      text: 'link',
      marks: [{ type: 'link', href: 'https://example.com/a' }],
    })
    expect(content[11]).toEqual({
      type: 'mention',
      userId: 'user_1',
      label: 'Ada',
    })
    expect(content[12]).toEqual({ type: 'text', text: ' and *literal*.' })
  })

  it('imports nested lists, numbered starts and checklists', () => {
    const { doc, losses } = importMarkdown(
      '- Alpha\n  - Nested\n- Beta\n\n3. First\n4. Second\n\n- [x] Done\n- [ ] Open\n',
      { createId: createSequentialId() }
    )
    expect(losses).toEqual([])
    expect(doc.blocks.map((block) => block.type)).toEqual([
      'bulleted-list',
      'numbered-list',
      'checklist',
    ])
    const bullets = doc.blocks[0]?.data as {
      items: { content: unknown; children: unknown[] }[]
    }
    expect(bullets.items).toHaveLength(2)
    expect(bullets.items[0]?.children).toHaveLength(1)
    expect((doc.blocks[1]?.data as { start: number }).start).toBe(3)
    const checks = doc.blocks[2]?.data as {
      items: { checked: boolean }[]
    }
    expect(checks.items.map((item) => item.checked)).toEqual([true, false])
  })

  it('normalizes mixed and ordered task lists with losses', () => {
    const mixed = importMarkdown('1. One\n   - Nested bullet\n')
    expect(mixed.doc.blocks[0]?.type).toBe('numbered-list')
    expect(mixed.losses.map((loss) => loss.code)).toEqual(['markdown/degraded'])
    const orderedTasks = importMarkdown('1. [ ] Task\n')
    expect(orderedTasks.doc.blocks[0]?.type).toBe('checklist')
    expect(orderedTasks.losses.map((loss) => loss.code)).toEqual([
      'markdown/degraded',
    ])
    const partial = importMarkdown('- Plain\n- [ ] Boxed\n')
    expect(partial.doc.blocks[0]?.type).toBe('checklist')
    expect(partial.losses.map((loss) => loss.code)).toEqual([
      'markdown/degraded',
    ])
  })

  it('imports quotes, alerts, dividers and code', () => {
    const { doc, losses } = importMarkdown(
      '> Quoted.\n\n> [!TIP]\n> Helpful.\n\n---\n\n```ts:app.ts\nconst a = 1\n```\n\n    indented()\n',
      { createId: createSequentialId() }
    )
    expect(losses).toEqual([])
    expect(doc.blocks.map((block) => block.type)).toEqual([
      'quote',
      'callout',
      'divider',
      'code',
      'code',
    ])
    expect((doc.blocks[1]?.data as { tone: string }).tone).toBe('success')
    expect(doc.blocks[3]?.data).toMatchObject({
      language: 'ts',
      filename: 'app.ts',
      source: 'const a = 1',
    })
    expect(doc.blocks[4]?.data).toMatchObject({ source: 'indented()' })
  })

  it('maps mermaid fences to mermaid blocks and guards info strings', () => {
    const mermaid = importMarkdown('```mermaid\ngraph TD; A-->B\n```\n')
    expect(mermaid.doc.blocks[0]?.type).toBe('mermaid')
    expect(mermaid.losses).toEqual([])
    const badInfo = importMarkdown('```not a language\nx\n```\n')
    expect(badInfo.doc.blocks[0]?.data).toMatchObject({ source: 'x' })
    expect(badInfo.losses.map((loss) => loss.code)).toEqual([
      'markdown/degraded',
    ])
    const unclosed = importMarkdown('```ts\nconst a = 1\n')
    expect(unclosed.doc.blocks[0]?.type).toBe('code')
    expect(unclosed.losses.map((loss) => loss.code)).toEqual([
      'markdown/degraded',
    ])
  })

  it('imports tables with alignment and reports ragged rows', () => {
    const { doc, losses } = importMarkdown(
      '| Name | N |\n| :--- | ---: |\n| Ada | 2 | extra |\n',
      { createId: createSequentialId() }
    )
    expect(doc.blocks[0]?.type).toBe('table')
    expect(
      (doc.blocks[0]?.data as { columns: { align?: string }[] }).columns
    ).toEqual([
      expect.objectContaining({ align: 'left' }),
      expect.objectContaining({ align: 'right' }),
    ])
    expect(losses.map((loss) => loss.code)).toEqual(['markdown/degraded'])
    const noDelimiter = importMarkdown('| Just | pipes |\n')
    expect(noDelimiter.doc.blocks[0]?.type).toBe('paragraph')
  })

  it('imports portable reference and dependency links', () => {
    const { doc, losses } = importMarkdown(
      '[Login bug](876:issue/iss_1 "OAuth loop.")\n\nBlocked by: [Auth](876:milestone/ms_1)\n',
      { createId: createSequentialId() }
    )
    expect(losses).toEqual([])
    expect(doc.blocks.map((block) => block.type)).toEqual([
      'reference',
      'dependency',
    ])
    expect(doc.blocks[0]?.data).toMatchObject({
      targetType: 'issue',
      targetId: 'iss_1',
      fallback: { title: 'Login bug', summary: 'OAuth loop.' },
    })
    expect(doc.blocks[1]?.data).toMatchObject({
      targetType: 'milestone',
      kind: 'blocked-by',
      fallbackTitle: 'Auth',
    })
  })

  it('imports standalone images and drops unsafe sources', () => {
    const ok = importMarkdown('![Alt](https://example.com/a.png)\n')
    expect(ok.doc.blocks[0]?.type).toBe('image')
    expect(ok.losses).toEqual([])
    const dropped = importMarkdown('![Alt](http://example.com/a.png)\n')
    expect(dropped.doc.blocks).toHaveLength(0)
    expect(dropped.losses.map((loss) => loss.code)).toEqual([
      'markdown/unsupported-block',
    ])
  })

  it('resolves reference-style links and skips definitions', () => {
    const { doc, losses } = importMarkdown(
      'See [the docs][d].\n\n[d]: https://example.com/docs\n',
      { createId: createSequentialId() }
    )
    expect(losses).toEqual([])
    expect(doc.blocks).toHaveLength(1)
    expect(JSON.stringify(doc.blocks[0])).toContain('https://example.com/docs')
    const unresolved = importMarkdown('See [the docs][missing].\n')
    expect(JSON.stringify(unresolved.doc.blocks[0])).toContain(
      '[the docs][missing]'
    )
  })

  it('reports html, math, footnotes, frontmatter and hard breaks', () => {
    const { doc, losses } = importMarkdown(
      '---\ntitle: Meta\n---\n\n<div>Raw</div>\n\n<!-- note -->\n\nText with  \nbreak and footnote.[^1]\n\n[^1]: def\n\n$$\nx^2\n$$\n\n<b>inline</b> kept.\n',
      { createId: createSequentialId() }
    )
    const codes = losses.map((loss) => loss.code)
    expect(codes).toContain('markdown/unsupported-block')
    expect(codes).toContain('markdown/unsupported-inline')
    expect(codes).toContain('markdown/degraded')
    expect(losses.some((loss) => loss.line !== undefined)).toBe(true)
    expect(
      losses.filter((loss) => loss.code === 'markdown/unsupported-block').length
    ).toBeGreaterThanOrEqual(4)
    expect(doc.blocks.length).toBeGreaterThan(0)
    expect(validateRichDoc(JSON.parse(JSON.stringify(doc))).success).toBe(true)
  })

  it('drops unsafe link protocols but keeps the text', () => {
    const { doc, losses } = importMarkdown(
      'Click [here](javascript:alert(1)).\n',
      { createId: createSequentialId() }
    )
    const content = (
      doc.blocks[0]?.data as {
        content: { text: string; marks?: unknown[] }[]
      }
    ).content
    expect(content.map((node) => node.text).join('')).toContain('Click here.')
    expect(content.every((node) => node.marks === undefined)).toBe(true)
    expect(losses.map((loss) => loss.code)).toEqual([
      'markdown/unsupported-inline',
    ])
  })

  it('handles empty input, CRLF and determinism', () => {
    expect(importMarkdown('').doc.blocks).toEqual([])
    expect(importMarkdown('').losses).toEqual([])
    const crlf = importMarkdown('# T\r\n\r\nBody.\r\n')
    expect(crlf.doc.blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
    ])
    const first = importMarkdown('# T\n\nBody.\n', {
      createId: createSequentialId('blk_a'),
    })
    const second = importMarkdown('# T\n\nBody.\n', {
      createId: createSequentialId('blk_a'),
    })
    expect(second.doc).toEqual(first.doc)
  })

  it('imports the spike range into valid documents', () => {
    const { doc, losses } = importMarkdown(
      '# H\n\nText **b** *i* ~~s~~ `c` [l](https://example.com) @[U](user:u_1).\n\n- a\n  - b\n\n1. x\n\n- [ ] t\n\n> q\n\n---\n\n> [!NOTE]\n> n\n\n```js\nx\n```\n\n| A |\n| --- |\n| b |\n\n![a](https://example.com/a.png)\n\n[r](876:run/run_1)\n\n```mermaid\ng\n```\n',
      { createId: createSequentialId() }
    )
    expect(losses).toEqual([])
    expect(validateRichDoc(JSON.parse(JSON.stringify(doc))).success).toBe(true)
    expect(parseRichDoc(doc).blocks.length).toBeGreaterThan(10)
  })
})

describe('markdown export', () => {
  function exportDoc(doc: RichDoc): { markdown: string; codes: string[] } {
    const result = exportMarkdown(doc)
    return {
      markdown: result.markdown,
      codes: result.losses.map((loss) => loss.code),
    }
  }

  function docOf(type: string, data: unknown): RichDoc {
    return parseRichDoc({
      schema: '876.richdoc',
      version: 1,
      blocks: [{ id: 'blk_1', type, data }],
    })
  }

  it('exports the writing subset losslessly', () => {
    expect(
      exportDoc(
        docOf('paragraph', {
          content: [
            { type: 'text', text: 'Hi ' },
            { type: 'text', text: 'there', marks: [{ type: 'bold' }] },
            { type: 'mention', userId: 'user_1', label: 'Ada' },
          ],
        })
      )
    ).toEqual({ markdown: 'Hi **there**@[Ada](user:user_1)\n', codes: [] })

    expect(
      exportDoc(
        docOf('heading', { level: 2, content: [{ type: 'text', text: 'T' }] })
      )
    ).toEqual({ markdown: '## T\n', codes: [] })

    const list = exportDoc(
      docOf('bulleted-list', {
        items: [
          {
            id: 'blk_2',
            content: [{ type: 'text', text: 'a' }],
            children: [
              {
                id: 'blk_3',
                content: [{ type: 'text', text: 'b' }],
                children: [],
              },
            ],
          },
        ],
      })
    )
    expect(list).toEqual({ markdown: '- a\n  - b\n', codes: [] })
  })

  it('exports numbering starts, tasks, alerts and fences', () => {
    const numbered = exportDoc(
      docOf('numbered-list', {
        items: [
          { id: 'blk_2', content: [{ type: 'text', text: 'a' }], children: [] },
          { id: 'blk_3', content: [{ type: 'text', text: 'b' }], children: [] },
        ],
        start: 3,
      })
    )
    expect(numbered.markdown).toBe('3. a\n4. b\n')
    expect(numbered.codes).toEqual([])

    const tasks = exportDoc(
      docOf('checklist', {
        items: [
          {
            id: 'blk_2',
            content: [{ type: 'text', text: 'a' }],
            checked: true,
            children: [],
          },
        ],
      })
    )
    expect(tasks.markdown).toBe('- [x] a\n')

    const alert = exportDoc(
      docOf('callout', {
        tone: 'warning',
        content: [{ type: 'text', text: 'Careful.' }],
      })
    )
    expect(alert.markdown).toBe('> [!WARNING]\n> Careful.\n')

    const fence = exportDoc(
      docOf('code', { source: '```\nnested\n```', language: 'md' })
    )
    expect(fence.markdown).toBe('````md\n```\nnested\n```\n````\n')
    expect(fence.codes).toEqual([])
  })

  it('exports tables, images, references and dependencies', () => {
    const table = exportDoc(
      docOf('table', {
        columns: [
          { header: [{ type: 'text', text: 'N' }], align: 'left' },
          { header: [{ type: 'text', text: 'C' }] },
        ],
        rows: [
          {
            cells: [
              [{ type: 'text', text: 'a' }],
              [{ type: 'text', text: '1' }],
            ],
          },
        ],
      })
    )
    expect(table.markdown).toBe('| N | C |\n| :--- | --- |\n| a | 1 |\n')

    const reference = exportDoc(
      docOf('reference', {
        targetType: 'issue',
        targetId: 'iss_1',
        fallback: { title: 'Bug', summary: 'Fix it.' },
      })
    )
    expect(reference).toEqual({
      markdown: '[Bug](876:issue/iss_1 "Fix it.")\n',
      codes: [],
    })

    const dependency = exportDoc(
      docOf('dependency', {
        targetType: 'run',
        targetId: 'run_1',
        kind: 'blocks',
        fallbackTitle: 'Run',
      })
    )
    expect(dependency.markdown).toBe('Blocks: [Run](876:run/run_1)\n')
  })

  it('escapes markdown-significant text', () => {
    const { markdown, codes } = exportDoc(
      docOf('paragraph', {
        content: [
          { type: 'text', text: '# Hash *star* [bracket] `tick` <angle>' },
        ],
      })
    )
    expect(codes).toEqual([])
    expect(markdown).toBe(
      '\\# Hash \\*star\\* \\[bracket\\] \\`tick\\` \\<angle>\n'
    )
    const { doc, losses } = importMarkdown(markdown)
    expect(losses).toEqual([])
    expect(
      (
        doc.blocks[0]?.data as {
          content: { text: string }[]
        }
      ).content[0]?.text
    ).toBe('# Hash *star* [bracket] `tick` <angle>')
  })

  it('discloses every degraded export', () => {
    const cases: [string, unknown][] = [
      [
        'attachment',
        { url: 'https://example.com/a.pdf', filename: 'a.pdf', byteSize: 9 },
      ],
      [
        'bookmark',
        {
          url: 'https://example.com',
          title: 'T',
          description: 'D',
          siteName: 'S',
        },
      ],
      ['callout', { tone: 'neutral', content: [{ type: 'text', text: 'x' }] }],
      [
        'callout',
        {
          tone: 'info',
          title: [{ type: 'text', text: 'T' }],
          content: [{ type: 'text', text: 'x' }],
        },
      ],
      ['quote', { content: [{ type: 'text', text: 'x' }], attribution: 'Ada' }],
      [
        'table',
        {
          columns: [{ header: [{ type: 'text', text: 'H' }] }],
          rows: [],
          caption: [{ type: 'text', text: 'C' }],
        },
      ],
      [
        'image',
        {
          url: 'https://example.com/a.png',
          alt: 'a',
          width: 4,
          caption: [{ type: 'text', text: 'C' }],
        },
      ],
      ['mermaid', { source: 'g', title: [{ type: 'text', text: 'T' }] }],
      [
        'decision',
        {
          title: [{ type: 'text', text: 'T' }],
          status: 'accepted',
          content: [{ type: 'text', text: 'x' }],
        },
      ],
      [
        'interactive-html',
        { artifactId: 'art_1', artifactVersion: 1, title: 'T' },
      ],
    ]
    for (const [type, data] of cases) {
      const { codes } = exportDoc(docOf(type, data))
      expect(codes, type).toContain('markdown/export-loss')
    }
  })

  it('exports artifacts with metadata, preview and optional open link', () => {
    const bare = exportDoc(
      docOf('interactive-html', {
        artifactId: 'art_1',
        artifactVersion: 2,
        title: 'Demo',
        description: 'Try it.',
        previewUrl: 'https://example.com/p.png',
      })
    )
    expect(bare.markdown).toContain('**Interactive artifact (v2):** Demo')
    expect(bare.markdown).toContain('Try it.')
    expect(bare.markdown).toContain('![Demo](https://example.com/p.png)')
    expect(bare.markdown).not.toContain('art_1')

    const linked = exportMarkdown(
      docOf('interactive-html', {
        artifactId: 'art_1',
        artifactVersion: 2,
        title: 'Demo',
      }),
      {
        artifactUrl: (id, version) =>
          `https://app.local/artifacts/${id}?v=${version}`,
      }
    )
    expect(linked.markdown).toContain(
      '[Open artifact](https://app.local/artifacts/art_1?v=2)'
    )
  })

  it('exports empty documents to empty strings', () => {
    expect(
      exportMarkdown({ schema: '876.richdoc', version: 1, blocks: [] })
    ).toEqual({
      markdown: '',
      losses: [],
    })
  })
})

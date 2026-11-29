import { describe, expect, it } from 'vitest'

import {
  assertNoExportScript,
  extractExportHeadings,
  renderExportDocument,
  type RichDocExportShell,
} from './html-document.js'
import { richDocToStaticHtml } from './html.js'
import type { RichDoc } from './schema.js'

const DOC = {
  schema: '876.richdoc',
  version: 1,
  blocks: [
    {
      id: 'blk_h1',
      type: 'heading',
      data: {
        level: 1,
        content: [{ type: 'text', text: 'Title & <more>' }],
      },
    },
    {
      id: 'blk_p1',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'Body' }] },
    },
    {
      id: 'blk_h2',
      type: 'heading',
      data: { level: 2, content: [{ type: 'text', text: 'Second' }] },
    },
  ],
} as unknown as RichDoc

function shell(overrides?: Partial<RichDocExportShell>): RichDocExportShell {
  return {
    title: 'Plan title',
    bodyHtml: richDocToStaticHtml(DOC),
    headings: extractExportHeadings(DOC),
    revisionId: 'rev_1',
    sourceFormat: 'richdoc',
    converterVersion: 'richdoc-html/1',
    exportedAt: '2026-10-10T00:00:00.000Z',
    webUrl: 'https://app.876.example/plans/wpg_1',
    disclosures: [],
    ...overrides,
  }
}

describe('extractExportHeadings', () => {
  it('anchors h1-h3 blocks to the renderer block ids', () => {
    expect(extractExportHeadings(DOC)).toEqual([
      { id: 'rd-blk_h1', level: 1, text: 'Title & <more>' },
      { id: 'rd-blk_h2', level: 2, text: 'Second' },
    ])
  })
})

describe('renderExportDocument', () => {
  it('renders a deterministic standalone document', () => {
    const first = renderExportDocument(shell())
    const second = renderExportDocument(shell())
    expect(first).toBe(second)
    expect(first).toContain('<!doctype html>')
    expect(first).toContain('<title>Plan title</title>')
    expect(first).toContain('href="#rd-blk_h1"')
    expect(first).toContain('Title &amp; &lt;more&gt;')
    expect(first).toContain('id="rd-blk_h1"')
    expect(first).toContain('<details class="rd-record">')
    expect(first).toContain('rev_1')
  })

  it('keeps metadata out of the byte stream except as text', () => {
    const html = renderExportDocument(
      shell({
        disclosures: [
          'Image kept remote: https://x.example/a.png (signed url refused)',
        ],
      })
    )
    expect(html).toContain('Image kept remote')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<iframe')
  })

  it('ships responsive, print, and reduced-motion styles without scripts', () => {
    const html = renderExportDocument(shell())
    expect(html).toContain('@media print')
    expect(html).toContain('prefers-reduced-motion')
    expect(html).toContain('max-width')
    expect(() => assertNoExportScript(html)).not.toThrow()
  })

  it('rejects script and frame markup', () => {
    expect(() => assertNoExportScript('<script src="x"></script>')).toThrow(
      'richdoc/export-script-detected'
    )
    expect(() => assertNoExportScript('<SCRIPT >')).toThrow(
      'richdoc/export-script-detected'
    )
    expect(() => assertNoExportScript('<iframe src="x">')).toThrow(
      'richdoc/export-script-detected'
    )
  })
})

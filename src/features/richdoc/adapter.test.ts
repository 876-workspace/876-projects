import {
  createRichDocSpikeDoc,
  createSequentialId,
} from '@876/projects/richdoc'
import { describe, expect, it } from 'vitest'

import { createTiptapRichDocAdapter } from './adapter.js'

describe('tiptap richdoc adapter', () => {
  const adapter = createTiptapRichDocAdapter()

  it('identifies the engine and round-trips native state', () => {
    expect(adapter.engine).toBe('tiptap')
    const doc = createRichDocSpikeDoc(createSequentialId('blk'))
    const native = adapter.toNative(doc)
    const back = adapter.normalize(native)
    expect(back.blocks.map((block) => block.id)).toEqual(
      doc.blocks.map((block) => block.id)
    )
    expect(adapter.validate(back).success).toBe(true)
  })

  it('imports markdown with loss disclosure', () => {
    const result = adapter.importMarkdown('# Title\n\nHello **world**.')
    expect(result.doc.blocks.length).toBeGreaterThan(0)
    expect(Array.isArray(result.losses)).toBe(true)
  })

  it('exports markdown, html, and plain text through shared implementations', () => {
    const doc = createRichDocSpikeDoc(createSequentialId('blk'))
    const markdown = adapter.toMarkdown(doc)
    expect(typeof markdown.markdown).toBe('string')
    expect(Array.isArray(markdown.losses)).toBe(true)
    const html = adapter.toHtml(doc)
    expect(html).toContain('<article')
    expect(html).not.toContain('<script')
    const text = adapter.toPlainText(doc)
    expect(text.length).toBeGreaterThan(0)
    expect(text).not.toContain('<')
  })

  it('fails validation visibly for non-richdoc input', () => {
    const result = adapter.validate({ schema: 'other', blocks: [] })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues.length).toBeGreaterThan(0)
    }
  })
})

import { describe, expect, it } from 'vitest'

import {
  isRichFormat,
  markdownToRichDocDraft,
  parseStoredRichDoc,
  summarizeLosses,
} from './format.js'

describe('richdoc format helpers', () => {
  it('converts markdown to a rich draft', () => {
    const draft = markdownToRichDocDraft('# Plan\n\n- one\n- two\n')
    expect(draft.doc.schema).toBe('876.richdoc')
    expect(draft.doc.blocks.length).toBeGreaterThan(0)
  })

  it('parses stored rich content and rejects foreign shapes', () => {
    expect(parseStoredRichDoc(null)).toBeNull()
    expect(parseStoredRichDoc(undefined)).toBeNull()
    expect(parseStoredRichDoc({ nope: true })).toBeNull()
    const draft = markdownToRichDocDraft('Hello')
    const parsed = parseStoredRichDoc(JSON.parse(JSON.stringify(draft.doc)))
    expect(parsed?.blocks.length).toBe(1)
  })

  it('detects the rich format literal only', () => {
    expect(isRichFormat('richdoc')).toBe(true)
    expect(isRichFormat('markdown')).toBe(false)
    expect(isRichFormat(undefined)).toBe(false)
    expect(isRichFormat('RICHDOC')).toBe(false)
  })

  it('summarizes interchange losses for disclosure', () => {
    expect(summarizeLosses([])).toBeNull()
    const summary = summarizeLosses([
      { code: 'markdown/degraded', message: 'a' },
      { code: 'markdown/degraded', message: 'b' },
    ])
    expect(summary).toContain('2 approximations')
    expect(summary).toContain('markdown/degraded (×2)')
  })
})
